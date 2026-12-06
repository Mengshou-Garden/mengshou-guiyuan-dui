#!/usr/bin/env node
/** Bake code-defined UI silhouettes from original reference pixels. The edge
 * coverage is rasterized at 4x and saved as true RGBA8 PNG, never palette PNG.
 * This is a material build step; gameplay/text and 3D remain live components. */
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync,readdirSync,rmSync} from 'node:fs';
import {dirname,resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadAuditSharp} from '../../world/audit-sharp.mjs';

const GAME=resolve(dirname(fileURLToPath(import.meta.url)),'../../..'),args=process.argv.slice(2);
const arg=(key,fallback)=>args.includes(key)?args[args.indexOf(key)+1]:fallback;
const input=resolve(arg('--requests',resolve(GAME,'../evidence/v6.1-r6/alpha-capture/alpha-requests.json')));
const output=resolve(GAME,'assets/uialpha'),work=resolve(GAME,'art/v61-ui-alpha');
const sharp=loadAuditSharp(),sha=value=>createHash('sha256').update(value).digest('hex');
const registry=JSON.parse(readFileSync(resolve(GAME,'art/v61-ui-sources/asset-manifest.json'),'utf8'));
const requestFiles=[input,...arg('--extra-requests','').split(',').filter(Boolean).map(path=>resolve(path))];
const incoming=requestFiles.map(path=>JSON.parse(readFileSync(path,'utf8')));if(incoming.some(item=>item.version!==1))throw Error('Invalid alpha request schema');
const requests=new Map();for(const item of incoming.flatMap(item=>item.requests)){const prior=requests.get(item.key);if(prior&&JSON.stringify(prior)!==JSON.stringify(item))throw Error('Conflicting alpha request '+item.key);requests.set(item.key,item);}
const items=[...requests.values()];
const catalog={version:1,assets:{},entries:{}},records=[],sourceProof=[];
mkdirSync(output,{recursive:true});mkdirSync(work,{recursive:true});mkdirSync(resolve(work,'components'),{recursive:true});
const prior=existsSync(resolve(work,'manifest.json'))?JSON.parse(readFileSync(resolve(work,'manifest.json'),'utf8')):null;
const generatorSHA256=sha(readFileSync(fileURLToPath(import.meta.url)));
const previousComponents=new Map((prior?.generatorSHA256===generatorSHA256?prior.components:[]).map(item=>[item.key,item]));
const owned=new Set();
const uuid=name=>{const h=sha('mengshou/r6/ui-alpha/'+name);return h.slice(0,8)+'-'+h.slice(8,12)+'-5'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20,32);};
function meta(name){return{ver:'1.0.27',importer:'image',imported:true,uuid:uuid(name),files:['.json','.png'],subMetas:{},userData:{type:'raw',hasAlpha:true,redirect:'',fixAlphaTransparencyArtifacts:false}};}
const escape=text=>String(text).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
function shapeSvg(spec,left,top,width,height){
    const {rect:r,shape}=spec;
    const geometry=shape.polygon?.length?'<polygon points="'+shape.polygon.map(p=>p.join(',')).join(' ')+'"/>':
        `<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" rx="${Math.min(shape.radius||0,r.width/2,r.height/2)}"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width*4}" height="${height*4}" preserveAspectRatio="none" viewBox="${left} ${top} ${shape.rasterSize?r.width:width} ${shape.rasterSize?r.height:height}"><g fill="white">${geometry}</g></svg>`;
}
const sources=new Map();
async function source(board){
    if(sources.has(board))return sources.get(board);
    const item=registry.assets.find(x=>x.name===board);if(!item)throw Error('Unregistered source board '+board);
    const path=resolve(GAME,item.sourcePath),bytes=readFileSync(path),info=await sharp(bytes).metadata();
    const data={bytes,info,path,sha256:sha(bytes)};sources.set(board,data);return data;
}
async function bake(spec){
    const s=await source(spec.board),r=spec.rect;
    const cached=previousComponents.get(spec.key);
    if(cached&&cached.sourceSHA256===s.sha256&&JSON.stringify(cached.rect)===JSON.stringify(spec.rect)&&JSON.stringify(cached.shape)===JSON.stringify(spec.shape)){
        const path=resolve(GAME,cached.pngPath);
        if(existsSync(path)){
            const png=readFileSync(path);
            if(sha(png)===cached.pngSHA256){
                sourceProof.push(cached);owned.add('components/'+spec.key+'.png');
                if(cached.alphaPixels.transparent===cached.width*cached.height){const transparent=await sharp({create:{width:1,height:1,channels:4,background:{r:0,g:0,b:0,alpha:0}}}).png().toBuffer();return{spec,png:transparent,width:1,height:1,crop:cached.pixelCrop,empty:true};}
                return{spec,png,width:cached.width,height:cached.height,crop:cached.pixelCrop,empty:false};
            }
        }
    }
    const left=Math.max(0,Math.floor(r.x)),top=Math.max(0,Math.floor(r.y));
    const crop={left,top,width:Math.min(s.info.width,Math.ceil(r.x+r.width))-left,height:Math.min(s.info.height,Math.ceil(r.y+r.height))-top};
    if(crop.width<=0||crop.height<=0||r.x<0||r.y<0||r.x+r.width>s.info.width+.002||r.y+r.height>s.info.height+.002)throw Error('Bad source crop '+spec.key);
    const width=spec.shape.rasterSize?Math.ceil(spec.shape.rasterSize[0]):crop.width,height=spec.shape.rasterSize?Math.ceil(spec.shape.rasterSize[1]):crop.height;
    if(width>4090||height>4090)throw Error('Oversized UI cutout '+spec.key);
    let image=sharp(s.bytes).extract(crop).ensureAlpha();
    if(spec.shape.rasterSize)image=image.resize(width,height,{fit:'fill',kernel:'lanczos3'});
    const rgba=await image.raw().toBuffer();
    const mask=await sharp(Buffer.from(shapeSvg(spec,spec.shape.rasterSize?r.x:left,spec.shape.rasterSize?r.y:top,width,height))).resize(width,height,{kernel:'lanczos3'}).ensureAlpha().extractChannel('alpha').raw().toBuffer();
    let shadowMask,shadowInk,shadowDx=0,shadowDy=0;
    if(spec.shape.shadow){
        const s=spec.shape.shadow,sx=width/crop.width,sy=height/crop.height,blur=Math.max(.3,s.blur*Math.sqrt(sx*sy));
        const padding=Math.ceil(blur*4+Math.abs(s.dx*sx)+Math.abs(s.dy*sy)+2);
        const extended=await sharp(mask,{raw:{width,height,channels:1}})
            .extend({left:padding,right:padding,top:padding,bottom:padding,background:'#000000'}).greyscale().raw().toBuffer({resolveWithObject:true});
        const blurred=await sharp(extended.data,{raw:{width:extended.info.width,height:extended.info.height,channels:1}}).blur(blur).greyscale().raw().toBuffer();
        if(extended.info.channels!==1||blurred.length!==extended.info.width*extended.info.height)throw Error('Shadow blur must stay single-channel');
        // Read the centre only after blur. Sharp may reorder extract before
        // extend in one pipeline, which clips or rejects the intended area.
        shadowMask=Buffer.alloc(width*height);
        for(let y=0;y<height;y++)blurred.copy(shadowMask,y*width,(y+padding)*extended.info.width+padding,(y+padding)*extended.info.width+padding+width);
        if(shadowMask.length!==width*height)throw Error('Shadow mask dimensions changed');
        shadowInk=(s.color||'#4D3C23').slice(1).match(/../g).map(value=>parseInt(value,16));shadowDx=s.dx*sx;shadowDy=s.dy*sy;
    }
    const sampleShadow=(x,y)=>{
        const left=Math.floor(x),top=Math.floor(y),fx=x-left,fy=y-top;
        const at=(xx,yy)=>xx>=0&&yy>=0&&xx<width&&yy<height?shadowMask[yy*width+xx]/255:0;
        return (at(left,top)*(1-fx)+at(left+1,top)*fx)*(1-fy)+(at(left,top+1)*(1-fx)+at(left+1,top+1)*fx)*fy;
    };
    let zero=0,partial=0,opaque=0;
    // Corner repairs are background-only. Their opaque overlap under partial
    // foreground edge pixels prevents two complementary alphas leaving a dark
    // one-pixel seam. The visible foreground retains full soft coverage.
    for(let i=0;i<mask.length;i++){
        const coverage=spec.shape.inverse?(mask[i]<255?255:0):mask[i],foreground=spec.shape.shadow?.only?0:rgba[i*4+3]*coverage/(255*255);
        const shadow=shadowMask?sampleShadow(i%width-shadowDx,Math.floor(i/width)-shadowDy)*spec.shape.shadow.opacity:0;
        const alpha=foreground+shadow*(1-foreground),a=Math.round(alpha*255);
        if(shadow&&alpha)for(let c=0;c<3;c++)rgba[i*4+c]=Math.round((rgba[i*4+c]*foreground+shadowInk[c]*shadow*(1-foreground))/alpha);
        rgba[i*4+3]=a;if(!a)zero++;else if(a===255)opaque++;else partial++;
    }
    // Extrude edge colours into transparent texels to stop bilinear sampling
    // from mixing a cut-out forest colour into a cream/gold control edge.
    const bleed=Buffer.from(rgba);
    for(let pass=0;!spec.shape.originalBackdrop&&zero&&pass<3;pass++){
        const previous=Buffer.from(bleed);
        for(let y=0;y<height;y++)for(let x=0;x<width;x++){
            const i=(y*width+x)*4;if(previous[i+3])continue;
            for(const[dx,dy]of[[0,-1],[-1,0],[1,0],[0,1]]){const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=width||yy>=height)continue;const j=(yy*width+xx)*4;if(previous[j+3]){bleed[i]=previous[j];bleed[i+1]=previous[j+1];bleed[i+2]=previous[j+2];bleed[i+3]=1;break;}}
        }
    }
    if(!spec.shape.originalBackdrop)for(let i=0;i<rgba.length;i+=4)if(rgba[i+3]===0){rgba[i]=bleed[i];rgba[i+1]=bleed[i+1];rgba[i+2]=bleed[i+2];}
    const png=await sharp(rgba,{raw:{width,height,channels:4}}).png({compressionLevel:9,adaptiveFiltering:true,palette:false}).toBuffer();
    const componentPath='components/'+spec.key+'.png';writeFileSync(resolve(work,componentPath),png);owned.add(componentPath);
    const proof={...spec,sourcePath:relative(GAME,s.path),sourceSHA256:s.sha256,pixelCrop:crop,width,height,alphaPixels:{transparent:zero,partial,opaque},pngPath:'art/v61-ui-alpha/'+componentPath,pngSHA256:sha(png),bytes:png.length,
        method:spec.shape.shadow?.only?'Isolated continuous-alpha warm shadow, independent of the source scenery':spec.shape.shadow?'Original paper pixels with independent continuous-alpha soft shadow':spec.shape.originalBackdrop?'Original RGBA RGB retained for identical opaque-reference composition':spec.shape.rasterSize?'Declared stretched UI surface, 4x silhouette coverage, RGBA8 PNG':'Original integer pixels, 4x silhouette coverage, RGBA8 PNG; only alpha/fully transparent fringe RGB changed'};
    sourceProof.push(proof);
    if(zero===width*height){const transparent=await sharp({create:{width:1,height:1,channels:4,background:{r:0,g:0,b:0,alpha:0}}}).png().toBuffer();return{spec,png:transparent,width:1,height:1,crop,empty:true};}
    return{spec,png,width,height,crop,empty:false};
}
function pack(items){
    const pages=[];let page={items:[],width:2048,height:0,x:2,y:2,row:0};
    const close=()=>{if(!page.items.length)return;page.height=Math.ceil((page.y+page.row+2)/4)*4;page.width=Math.ceil(Math.max(...page.items.map(item=>item.x+item.width+2))/4)*4;pages.push(page);page={items:[],width:2048,height:0,x:2,y:2,row:0};};
    for(const item of [...items].sort((a,b)=>b.height-a.height||b.width-a.width)){
        if(item.width+4>page.width){close();page.width=Math.min(4096,Math.ceil((item.width+4)/4)*4);}
        if(page.x+item.width+2>page.width){page.x=2;page.y+=page.row+4;page.row=0;}
        if(page.y+item.height+2>4096){close();if(item.width+4>page.width)page.width=Math.min(4096,Math.ceil((item.width+4)/4)*4);}
        page.items.push({...item,x:page.x,y:page.y});page.x+=item.width+4;page.row=Math.max(page.row,item.height);
    }close();return pages;
}
for(const board of [...new Set(items.map(x=>x.board))].sort()){
    const baked=[];for(const spec of items.filter(x=>x.board===board))baked.push(await bake(spec));
    const pages=pack(baked);
    for(let i=0;i<pages.length;i++){
        const p=pages[i],name=board+'-alpha-'+String(i+1).padStart(2,'0');
        // Exact byte placement preserves hidden RGB extrusion at alpha=0;
        // source-over image compositing would erase that fringe information.
        const pixels=Buffer.alloc(p.width*p.height*4);
        for(const item of p.items){
            const raw=await sharp(item.png).ensureAlpha().raw().toBuffer();
            for(let y=0;y<item.height;y++)raw.copy(pixels,((item.y+y)*p.width+item.x)*4,y*item.width*4,(y+1)*item.width*4);
            // Extend the exact edge RGBA into the reserved two-pixel gutter.
            // Linear sampling at a rectangular tile boundary must not blend
            // with an artificially transparent atlas gap. Rounded cutouts
            // retain their real transparent edge texels through this copy.
            for(let y=-2;y<item.height+2;y++)for(let x=-2;x<item.width+2;x++){
                if(x>=0&&x<item.width&&y>=0&&y<item.height)continue;
                const sx=Math.max(0,Math.min(item.width-1,x)),sy=Math.max(0,Math.min(item.height-1,y));
                const at=((item.y+y)*p.width+item.x+x)*4,from=(sy*item.width+sx)*4;raw.copy(pixels,at,from,from+4);
            }
        }
        const png=await sharp(pixels,{raw:{width:p.width,height:p.height,channels:4}}).png({compressionLevel:9,adaptiveFiltering:true,palette:false}).toBuffer();
        writeFileSync(resolve(output,name+'.png'),png);writeFileSync(resolve(output,name+'.png.meta'),JSON.stringify(meta(name),null,2)+'\n');owned.add('atlas/'+name+'.png');owned.add('atlas/'+name+'.png.meta');
        catalog.assets[name]={width:p.width,height:p.height,board};
        for(const item of p.items){const r=item.spec.rect,resized=!!item.spec.shape.rasterSize||item.empty;catalog.entries[item.spec.key]={atlas:name,x:item.x+(resized?0:r.x-item.crop.left),y:item.y+(resized?0:r.y-item.crop.top),width:resized?item.width:r.width,height:resized?item.height:r.height};}
        records.push({name,source:'assets/uialpha/'+name+'.png',path:name+'.png',output:'ui-alpha/'+name+'.png',board,width:p.width,height:p.height,bytes:png.length,sha256:sha(png),uuid:uuid(name),ext:'.png'});
    }
    console.log(board+': '+baked.length+' transparent pieces / '+pages.length+' atlases');
}
writeFileSync(output+'.meta',JSON.stringify({ver:'1.2.0',importer:'directory',imported:true,uuid:uuid('bundle'),files:[],subMetas:{},userData:{isBundle:true,bundleName:'uialpha',priority:1,compressionType:{},isRemoteBundle:{},bundleConfigID:'default'}},null,2)+'\n');
const manifest={version:1,format:'RGBA8 PNG with continuous alpha',generator:'build-alpha-atlases/v1',generatorSHA256,requestFileSHA256:sha(readFileSync(input)),requestInputs:requestFiles.map(path=>({sha256:sha(readFileSync(path))})),assets:records,components:sourceProof,catalog,totalBytes:records.reduce((s,x)=>s+x.bytes,0)};
writeFileSync(resolve(work,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
writeFileSync(resolve(GAME,'assets/scripts/ui/ReferenceAlphaCatalog.ts'),'/** Generated from production UI shapes; do not edit atlas coordinates by hand. */\nexport const REFERENCE_ALPHA_CATALOG: {version:number;assets:Record<string,{width:number;height:number;board:string}>;entries:Record<string,{atlas:string;x:number;y:number;width:number;height:number}>} = '+JSON.stringify(catalog)+';\n');
for(const old of prior?.assets||[])if(!records.some(x=>x.name===old.name)){for(const suffix of['.png','.png.meta']){const file=resolve(output,old.name+suffix);if(file.startsWith(output+'/')&&existsSync(file))rmSync(file);}}
for(const old of prior?.components||[])if(!owned.has('components/'+old.key+'.png')){const file=resolve(work,'components',old.key+'.png');if(file.startsWith(resolve(work,'components')+'/')&&existsSync(file))rmSync(file);}
console.log(JSON.stringify({components:sourceProof.length,atlases:records.length,totalBytes:manifest.totalBytes,partialAlphaPixels:sourceProof.reduce((n,x)=>n+x.alphaPixels.partial,0)}));

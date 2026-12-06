import { BlockInputEvents, Button, Graphics, Mask, Node, ScrollView, Sprite, UIOpacity, UITransform, Vec2 } from 'cc';
import type { CampaignEntry } from '../contracts/Campaign';
import type { ParkSave } from './ParkSave';
import { collection, wallet } from './ParkSave';
import { COSMETIC_ITEMS, cosmeticItem, type CosmeticCategory, type CosmeticItem } from '../gameplay/core/CosmeticShopCore';
import { viewportFor, watchViewport } from '../ui/Responsive';
import { guardPageAssets, pic } from '../ui/LockedUI';
import { preloadUIV61, uiV61Art, uiV61Ready } from '../ui/UIV61Assets';
import { v4Button, v4Color, v4Icon, v4Node, v4Plate, v4Text } from '../world/v4/WorldV4UIArt';
import { sizes } from '../actors/StationSizes';
import { campaignReferenceLayout } from '../ui/CampaignReferenceLayout';
import { referenceLayout, referenceSlice, type ReferenceBoard, type ReferenceRect } from '../ui/UIReferenceAtlas';
import type { Viewport } from '../ui/Responsive';
import { drawReferenceExtrasPage } from './CampaignReferenceExtras';
import { roundedReferencePolygon, type ReferenceAlphaShape } from '../ui/ReferenceAlphaSpec';
import { campaignChapters, campaignCurrent, campaignResume, campaignStars,
    chapterContinue, CHALLENGE_SPECIES } from './CampaignPagesModel';

export type CampaignPage = 'chapters'|'map'|'collection'|'shop';
export interface CampaignView {
    page:CampaignPage;
    chapter:number;
    collectionTab:'animals'|'memories';
    category:CosmeticCategory;
    selected:string;
    ownedOnly:boolean;
    scroll:Record<string,number>;
    notice:string;
}
export interface CampaignPageActions {
    update(patch:Partial<CampaignView>):void;
    home():boolean|void;
    play(index:number):void;
    purchase(id:string):void;
    equip(id:string|null,category:CosmeticCategory):void;
    ready?():void;
    failed?():void;
}
const ink='#214E25', muted='#75603B', cream='#FFF5DD';
const categoryLabels:Record<CosmeticCategory,string>={vehicle:'车辆',platform:'站台',cheer:'欢呼',frame:'相框'};
const remove=(node?:Node)=>{if(node?.isValid){node.removeFromParent();node.destroy();}};

function illustration(parent:Node,key:string,x:number,y:number,width:number,height:number,tint?:string):Node{
    const source=sizes[key]||[width,height],scale=Math.min(width/source[0],height/source[1]);
    const w=source[0]*scale,h=source[1]*scale;
    const node=pic(parent,'Illustration-'+key,'uistation',key,540+(x-w/2)*3,960-(y+h/2)*3,w*3,h*3);
    if(tint){const sprite=node.getComponent(Sprite);if(sprite)sprite.color=v4Color(tint);}
    return node;
}
function stars(parent:Node,x:number,y:number,count:number,scale=9):void{
    const node=v4Node(parent,'Stars-'+count,x,y,scale*6,scale*2),g=node.addComponent(Graphics);
    for(let j=0;j<3;j++){
        g.fillColor=v4Color(j<count?'#FFD34F':'#D6C69C');g.strokeColor=v4Color(j<count?'#BA7A21':'#B6A579');g.lineWidth=.75;
        for(let k=0;k<10;k++){
            const a=Math.PI/2+k*Math.PI/5,r=scale*(k%2?.44:1),px=(j-1)*scale*2.05+Math.cos(a)*r,py=Math.sin(a)*r;
            if(k===0)g.moveTo(px,py);else g.lineTo(px,py);
        }g.close();g.fill();g.stroke();
    }
}
function attachButton(node:Node,action:()=>void,enabled=true):void{
    const button=node.addComponent(Button);button.transition=0;button.interactable=enabled;
    node.on(Button.EventType.CLICK,()=>{if(button.interactable)action();});
}

const rr=(x:number,y:number,width:number,height:number):ReferenceRect=>({x,y,width,height});
/** Exact top-left source pixels of the user's boards 16 / 33, mapped to game
 * screens 17 / 24. Frames, lettering and illustrations remain original pixels;
 * changing game values are deliberately excluded from those image slices. */
export const CAMPAIGN_REFERENCE_PIXELS={
    chapters:{width:898,height:1752,back:rr(30,38,76,77),heading:rr(183,87,526,129),count:rr(272,211,353,63),
        countText:rr(313,219,278,45),continue:rr(95,299,707,145),continueNumber:rr(477,329,53,82),
        current:rr(8,454,880,418),currentArt:rr(27,470,472,375),currentTitle:rr(504,482,328,123),
        currentRange:rr(511,615,235,53),currentStars:rr(656,681,100,49),viewCurrent:rr(519,744,295,87),
        all:rr(80,881,737,62),drawer:rr(28,968,812,609),rail:rr(850,948,31,611),thumb:rr(856,1016,19,111),
        rows:[rr(28,968,812,205),rr(28,1178,812,202),rr(28,1387,812,190)],
        scenes:[rr(40,980,339,176),rr(40,1190,350,173),rr(41,1399,350,161)],
        titles:[rr(397,987,270,100),rr(410,1203,275,91),rr(411,1409,254,95)],
        ranges:[rr(401,1098,216,52),rr(412,1305,219,52),rr(412,1516,220,51)],
        lock:rr(736,1088,56,62),locks:[rr(736,1088,56,62),rr(736,1299,56,62),rr(736,1507,56,62)],footer:rr(258,1607,380,96)},
    collection:{width:852,height:1846,brand:rr(238,17,381,147),heading:rr(154,251,545,124),back:rr(23,278,85,85),
        tabs:rr(27,390,798,103),animals:rr(29,392,419,94),memories:rr(448,392,375,94),
        found:rr(244,504,367,67),foundText:rr(310,514,237,43),drawer:rr(14,576,825,858),
        rows:[rr(16,578,820,280),rr(16,866,820,280),rr(16,1154,820,280)],
        portraits:[rr(31,588,435,250),rr(28,875,441,253),rr(28,1160,441,254)],
        names:[rr(515,601,211,83),rr(515,887,211,79),rr(515,1173,211,80)],
        seats:[rr(505,692,273,66),rr(505,980,273,65),rr(505,1267,273,65)],
        facilities:[rr(505,762,275,66),rr(505,1049,275,66),rr(505,1335,275,66)],
        unknown:rr(22,1437,811,111),unknownCopy:rr(58,1468,329,45),divider:rr(412,1461,5,56),
        questions:[rr(442,1450,71,74),rr(535,1450,71,74),rr(630,1450,71,74),rr(725,1450,71,74)],
        continue:rr(28,1558,797,129),more:rr(302,1713,247,50)},
} as const;

interface ReferenceSpace {node:Node;x:number;y:number}
/** Rectangle subtraction keeps every static backdrop pixel in place while
 * leaving genuine holes for independently clipped, interactive UI components. */
function referenceRemainder(area:ReferenceRect,holes:readonly ReferenceRect[]):ReferenceRect[]{
    let pieces=[area];
    for(const h of holes)pieces=pieces.flatMap(p=>{
        const x=Math.max(p.x,h.x),y=Math.max(p.y,h.y),right=Math.min(p.x+p.width,h.x+h.width),bottom=Math.min(p.y+p.height,h.y+h.height);
        if(right<=x||bottom<=y)return[p];
        return[rr(p.x,p.y,p.width,y-p.y),rr(p.x,bottom,p.width,p.y+p.height-bottom),rr(p.x,y,x-p.x,bottom-y),rr(right,y,p.x+p.width-right,bottom-y)].filter(r=>r.width>0&&r.height>0);
    });
    return pieces;
}

function drawReferenceCampaignPage(parent:Node,v:Viewport,catalog:readonly CampaignEntry[],save:ParkSave,state:CampaignView,actions:CampaignPageActions):void{
    const chapterPage=state.page==='chapters',spec=chapterPage?CAMPAIGN_REFERENCE_PIXELS.chapters:CAMPAIGN_REFERENCE_PIXELS.collection;
    const board:ReferenceBoard=chapterPage?'reference-chapters':'reference-collection',layout=referenceLayout(v,spec.width,spec.height);
    const canvas=v4Node(parent,'ReferenceCanvas',layout.left,layout.top,spec.width,spec.height);canvas.getComponent(UITransform)!.setAnchorPoint(0,1);canvas.setScale(layout.scale,layout.scale,1);
    const root:ReferenceSpace={node:canvas,x:0,y:0},full=rr(0,0,spec.width,spec.height);
    const group=(space:ReferenceSpace,name:string,r:ReferenceRect):ReferenceSpace=>({node:v4Node(space.node,name,r.x+r.width/2-space.x,space.y-r.y-r.height/2,r.width,r.height),x:r.x+r.width/2,y:r.y+r.height/2});
    const art=(space:ReferenceSpace,name:string,source:ReferenceRect,destination=source,alpha?:ReferenceAlphaShape)=>{
        // These two pages own a fixed original 2D backdrop. Its extracted
        // corners are valid only at the unchanged source rectangle.
        const restoreCorners=!!alpha&&source.x===destination.x&&source.y===destination.y&&source.width===destination.width&&source.height===destination.height;
        return referenceSlice(space.node,board,source,destination.x+destination.width/2-space.x,space.y-destination.y-destination.height/2,destination.width,destination.height,{name,alpha,restoreCorners});
    };
    const shifted=(part:ReferenceRect,from:ReferenceRect,to:ReferenceRect)=>rr(to.x+(part.x-from.x)*to.width/from.width,to.y+(part.y-from.y)*to.height/from.height,part.width*to.width/from.width,part.height*to.height/from.height);
    const pieces=(space:ReferenceSpace,name:string,source:ReferenceRect,destination=source,holes:readonly ReferenceRect[]=[],alpha?:ReferenceAlphaShape)=>referenceRemainder(source,holes).forEach((r,i)=>{
        // One source pixel of original neighbouring artwork is bleed only;
        // adjacent quads retain identical coordinates and never expose a seam.
        const left=Math.max(source.x,r.x-1),top=Math.max(source.y,r.y-1),right=Math.min(source.x+source.width,r.x+r.width+1),bottom=Math.min(source.y+source.height,r.y+r.height+1),sample=rr(left,top,right-left,bottom-top);
        art(space,name+'-'+i,sample,shifted(sample,source,destination),alpha);
    });
    const text=(space:ReferenceSpace,name:string,value:string,r:ReferenceRect,size:number,color=ink,visible=true,align:0|1|2=1)=>{
        const label=v4Text(space.node,name,value,r.x+r.width/2-space.x,space.y-r.y-r.height/2,r.width,r.height,size,color,true,align);
        label.lineHeight=size*1.05;label.enableWrapText=false;label.node.active=visible;return label;
    };
    const semantic=(space:ReferenceSpace,name:string,value:string,r:ReferenceRect)=>text(space,name,value,r,36,ink,false);
    const hitAreas:{space:ReferenceSpace;visible:ReferenceRect;left:number;right:number;top:number;bottom:number}[]=[];
    const hit=(space:ReferenceSpace,invoke:()=>void)=>{
        const t=space.node.getComponent(UITransform)!,width=Math.max(t.width,44/layout.scale),height=Math.max(t.height,44/layout.scale);
        hitAreas.push({space,visible:rr(space.x-t.width/2,space.y-t.height/2,t.width,t.height),left:space.x-width/2,right:space.x+width/2,top:space.y-height/2,bottom:space.y+height/2});attachButton(space.node,invoke);
    };
    const navigate=(patch:Partial<CampaignView>)=>actions.update({...patch,notice:''});
    const imageButton=(space:ReferenceSpace,name:string,r:ReferenceRect,label:string,invoke:()=>void)=>{const b=group(space,name,r);art(b,'OriginalControl',r,r,{radius:Math.min(r.width,r.height)*.48});semantic(b,'Label',label,r);hit(b,invoke);return b;};
    const clearPaper=(space:ReferenceSpace,name:string,r:ReferenceRect)=>art(space,name,chapterPage?rr(837,481,12,350):rr(790,596,14,233),r);
    // Contain preserves the approved proportions. Neutral margins occupy only
    // extra device space; they never stretch or repeat a strip of the artwork.
    const margin=v4Node(parent,'ReferenceMargins',(v.left+v.right)/2,(v.top+v.bottom)/2,v.width,v.height),marginArt=margin.addComponent(Graphics);
    marginArt.fillColor=v4Color('#173D25');marginArt.rect(-v.width/2,-v.height/2,v.width,v.height);marginArt.fill();margin.setSiblingIndex(0);
    canvas.setSiblingIndex(parent.children.length-1);
    const chapters=campaignChapters(catalog,save),resume=campaignResume(catalog,save);
    function scrolling(name:string,r:ReferenceRect,contentHeight:number,initial=0):{space:ReferenceSpace;view:Node;controller:ScrollView;maximum:number}{
        const view=group(root,name,r).node;view.addComponent(Mask);const controller=view.addComponent(ScrollView);
        controller.horizontal=false;controller.vertical=true;controller.inertia=true;controller.elastic=false;controller.cancelInnerEvents=true;
        const content=v4Node(view,'Content',-r.width/2,r.height/2,r.width,Math.max(contentHeight,r.height));content.getComponent(UITransform)!.setAnchorPoint(0,1);controller.content=content;
        const maximum=Math.max(0,contentHeight-r.height),offset=Math.max(0,Math.min(maximum,state.scroll[name]??initial));state.scroll[name]=offset;
        controller.scrollToOffset(new Vec2(0,offset),0);
        view.on('scrolling',()=>{if(view.isValid)state.scroll[name]=Math.max(0,Math.min(maximum,controller.getScrollOffset().y));});
        return{space:{node:content,x:r.x,y:r.y},view,controller,maximum};
    }
    if(chapterPage){
        const c=CAMPAIGN_REFERENCE_PIXELS.chapters;
        pieces(root,'OriginalBackdrop',full,full,[c.back,c.heading,c.count,c.continue,c.current,c.all,c.drawer,c.rail,c.footer]);
        const heading=group(root,'Heading',c.heading);art(heading,'OriginalTitle',c.heading);semantic(heading,'Title','趣味闯关',c.heading);
        imageButton(root,'Back',c.back,'返回',()=>actions.home());
        const count=group(root,'CampaignCount',c.count);pieces(count,'OriginalCountFrame',c.count,c.count,[c.countText]);art(count,'CountBlank',rr(297,219,12,45),c.countText);
        text(count,'Label',chapters.length+'章 · '+catalog.length+'关',c.countText,41);
        const proceed=group(root,'ContinueCampaign',c.continue),number=String(resume+1),extra=Math.max(0,number.length-1)*43;
        if(!extra){pieces(proceed,'OriginalContinue',c.continue,c.continue,[c.continueNumber]);art(proceed,'NumberBlank',rr(686,329,6,82),c.continueNumber);}
        else{
            const area=rr(232,324,446+extra/2,91);pieces(proceed,'OriginalContinue',c.continue,c.continue,[area]);art(proceed,'NumberBlank',rr(696,324,5,91),area);
            art(proceed,'ContinueWords',rr(237,328,237,81),rr(237-extra/2,328,237,81));
            art(proceed,'ContinueSuffix',rr(526,329,82,80),rr(526+extra/2,329,82,80));
            art(proceed,'ContinueArrow',rr(622,341,45,55),rr(622+extra/2,341,45,55));
        }
        text(proceed,'CurrentLevel',number,rr(c.continueNumber.x-extra/2,c.continueNumber.y,c.continueNumber.width+extra,c.continueNumber.height),80,cream);
        semantic(proceed,'Label','继续第 '+(resume+1)+' 关',c.continue);hit(proceed,()=>actions.play(resume));
        const selected=chapters[Math.floor(resume/20)],card=group(root,'CurrentChapter',c.current);
        pieces(card,'OriginalChapterFrame',c.current,c.current,[c.currentArt,c.currentTitle,c.currentRange,c.currentStars,c.viewCurrent]);
        const currentScene=group(card,'CurrentChapterScene',c.currentArt);
        if(selected.index<4){const source=selected.index===0?c.currentArt:c.scenes[selected.index-1];art(currentScene,'OriginalChapterScene',source,c.currentArt);}
        else{currentScene.node.addComponent(Mask);const k=Math.max(c.currentArt.width/384,c.currentArt.height/384);uiV61Art(currentScene.node,'campaign-chapter-scenes',0,0,384*k,384*k,selected.index%6,3,2);}
        if(selected.index<4){art(card,'OriginalChapterTitle',selected.index===0?c.currentTitle:c.titles[selected.index-1],c.currentTitle);art(card,'OriginalChapterRange',selected.index===0?c.currentRange:c.ranges[selected.index-1],c.currentRange);}
        else{
            clearPaper(card,'TitleBlank',c.currentTitle);text(card,'CurrentOrdinalNative',selected.ordinal,rr(504,482,328,54),49);text(card,'CurrentTitleNative',selected.title,rr(504,542,328,63),48);
            art(card,'RangeFrame',c.currentRange);art(card,'RangeBlank',rr(721,624,10,31),rr(542,624,180,31));text(card,'RangeNative','第'+(selected.start+1)+'–'+selected.end+'关',rr(527,620,205,43),33);
        }
        semantic(card,'ChapterOrdinal',selected.ordinal,rr(504,482,328,54));semantic(card,'ChapterTitle',selected.title,rr(504,542,328,63));semantic(card,'ChapterRange','第 '+(selected.start+1)+'–'+selected.end+' 关',c.currentRange);
        art(card,'StarCountBlank',rr(815,681,12,49),c.currentStars);text(card,'ChapterStars',selected.stars+'/'+selected.total*3,c.currentStars,40);
        imageButton(card,'ViewCurrentChapter',c.viewCurrent,'查看本章',()=>navigate({page:'map',chapter:selected.index}));
        const all=group(root,'AllChapters',c.all);art(all,'OriginalAllChapters',c.all);semantic(all,'Label','全部章节',c.all);
        // The original board has one clearly labelled collection entrance.
        imageButton(root,'CosmeticShop',c.footer,'装扮收藏',()=>navigate({page:'collection'}));
        art(root,'DrawerBlank',rr(16,982,7,567),c.drawer);
        const rowTop=(i:number)=>i<3?i*210:629+(i-3)*210;
        const list=scrolling('ChapterDrawer',c.drawer,rowTop(chapters.length-1)+190,rowTop(Math.min(chapters.length-1,selected.index+1)));
        chapters.forEach((item,i)=>{
            const sourceIndex=i>=1&&i<=3?i-1:2,source=c.rows[sourceIndex],dest=rr(c.drawer.x,c.drawer.y+rowTop(i),source.width,source.height),row=group(list.space,'Chapter'+i,dest);
            const lockSource=c.locks[sourceIndex],lock=shifted(lockSource,source,dest);
            // All three rows in the latest board contain a lock. Remove each
            // source lock before painting the actual saved availability.
            pieces(row,i>=1&&i<=3?'OriginalChapterRow':'OriginalRowFrame',source,dest,[lockSource],{polygon:roundedReferencePolygon(source,38)});
            clearPaper(row,'LockBlank',lock);
            if(i!==1&&i!==2&&i!==3){
                const imageRect=shifted(c.scenes[2],source,dest),titleRect=shifted(c.titles[2],source,dest),rangeRect=shifted(c.ranges[2],source,dest);
                const scene=group(row,'ChapterScene',imageRect);scene.node.addComponent(Mask);const k=Math.max(imageRect.width/384,imageRect.height/384);uiV61Art(scene.node,'campaign-chapter-scenes',0,0,384*k,384*k,i%6,3,2);
                clearPaper(row,'RowTitleBlank',titleRect);text(row,'NativeChapterOrdinal',item.ordinal,rr(titleRect.x,titleRect.y,titleRect.width,43),40,ink,true,0);text(row,'NativeChapterTitle',item.title,rr(titleRect.x,titleRect.y+44,titleRect.width,titleRect.height-44),41,ink,true,0);
                art(row,'RowRangeBlank',rr(620,1528,7,26),rr(rangeRect.x+25,rangeRect.y+10,rangeRect.width-50,rangeRect.height-20));text(row,'NativeChapterRange','第'+(item.start+1)+'–'+item.end+'关',rangeRect,32);
            }
            if(!item.available)art(row,'NativeLockedState',lockSource,lock);
            semantic(row,'ChapterTitle',item.ordinal+'\n'+item.title,rr(dest.x+370,dest.y+12,320,99));semantic(row,'ChapterRange','第 '+(item.start+1)+'–'+item.end+' 关',rr(dest.x+373,dest.y+132,230,54));
            semantic(row,'ChapterProgress',item.available?'星星 '+item.stars+'/'+item.total*3:'完成第 '+item.start+' 关解锁',dest);attachButton(row.node,()=>navigate({page:'map',chapter:i}));
        });
        pieces(root,'OriginalScrollRail',c.rail,c.rail,[c.thumb]);art(root,'RailBlank',rr(856,1170,19,111),c.thumb);
        const thumb=art(root,'ChapterScrollThumb',c.thumb),travel=c.rail.height-c.thumb.height-18;
        const update=()=>{const ratio=list.maximum?(state.scroll.ChapterDrawer||0)/list.maximum:0;thumb.setPosition(c.thumb.x+c.thumb.width/2,-(c.rail.y+9+c.thumb.height/2+travel*ratio),0);};
        list.view.on('scrolling',update);update();
    }else{
        const c=CAMPAIGN_REFERENCE_PIXELS.collection;
        pieces(root,'OriginalBackdrop',full,full,[c.brand,c.heading,c.back,c.tabs,c.found,c.drawer,c.unknown,c.continue,c.more]);
        art(root,'OriginalBrand',c.brand);const heading=group(root,'Heading',c.heading);art(heading,'OriginalTitle',c.heading);semantic(heading,'Title','挑战收藏',c.heading);
        imageButton(root,'Back',c.back,'返回',()=>navigate({page:'chapters'}));
        // Tabs are separate actual buttons; the selected skin comes from the
        // approved green tab, with the words swapped only on the other state.
        pieces(root,'OriginalTabFrame',c.tabs,c.tabs,[c.animals,c.memories]);
        const animals=group(root,'AnimalsTab',c.animals),memories=group(root,'MemoriesTab',c.memories);
        if(state.collectionTab==='animals'){art(animals,'OriginalAnimalsTab',c.animals);art(memories,'OriginalMemoriesTab',c.memories);}
        else{
            art(animals,'OriginalInactiveTab',c.memories,c.animals);art(memories,'OriginalActiveTab',c.animals,c.memories);
            art(animals,'InactiveTabBlank',rr(787,412,12,47),rr(c.animals.x+70,412,c.animals.width-140,47));text(animals,'TabTitle','动物图鉴',rr(c.animals.x+35,404,c.animals.width-70,64),48);
            art(memories,'ActiveTabBlank',rr(61,411,12,48),rr(c.memories.x+50,410,c.memories.width-100,51));text(memories,'TabTitle','章节纪念',rr(c.memories.x+20,404,c.memories.width-40,64),48,cream);
        }
        semantic(animals,'Label','动物图鉴',c.animals);semantic(memories,'Label','章节纪念',c.memories);hit(animals,()=>navigate({collectionTab:'animals'}));hit(memories,()=>navigate({collectionTab:'memories'}));
        const counts=collection(catalog,save),found=CHALLENGE_SPECIES.filter(s=>(counts[s.id]||0)>0),animalTab=state.collectionTab==='animals';
        const count=group(root,animalTab?'FoundSpecies':'FoundMemories',c.found);pieces(count,'OriginalCountPill',c.found,c.found,[c.foundText]);art(count,'CountBlank',rr(277,514,15,43),c.foundText);
        text(count,'Label',animalTab?'已发现'+found.length+'/7种':'已收集'+chapters.filter(ch=>ch.complete).length+'/'+chapters.length+'枚纪念',rr(c.found.x+25,c.foundText.y,c.found.width-50,c.foundText.height),animalTab?40:30);
        art(root,'CollectionDrawerBlank',rr(2,578,10,856),c.drawer);
        if(animalTab){
            const list=scrolling('SpeciesDrawer',c.drawer,Math.max(c.drawer.height,(found.length-1)*288+282));
            found.forEach((species,i)=>{
                const known=species.id==='rabbit'?0:species.id==='penguin'?1:species.id==='monkey'?2:-1,index=Math.max(0,known),source=c.rows[index],dest=rr(16,578+i*288,820,280),row=group(list.space,'Species-'+species.id,dest);
                const areas=[c.portraits[index],c.names[index],c.seats[index],c.facilities[index]];
                pieces(row,'OriginalSpeciesFrame',source,dest,areas);
                const portrait=shifted(areas[0],source,dest),name=shifted(areas[1],source,dest),seat=shifted(areas[2],source,dest),facility=shifted(areas[3],source,dest);
                const habitat=group(row,'Habitat',portrait),seatNode=group(row,'SeatPill',seat),facilityNode=group(row,'FacilityPill',facility);
                if(known>=0){art(habitat,'OriginalAnimalAndHome',areas[0],portrait);art(row,'OriginalSpeciesName',areas[1],name);art(seatNode,'OriginalSeatPill',areas[2],seat);art(facilityNode,'OriginalFacilityPill',areas[3],facility);}
                else{
                    clearPaper(habitat,'PortraitBlank',portrait);illustration(habitat.node,'actor-'+species.id,0,0,portrait.width-30,portrait.height-8);
                    clearPaper(row,'NameBlank',name);text(row,'NativeSpeciesName',species.title,name,68);
                    art(seatNode,'OriginalSeatShape',c.seats[0],seat);art(seatNode,'SeatValueBlank',rr(749,705,15,34),rr(seat.x+93,seat.y+13,seat.width-125,36));text(seatNode,'NativeSeats','占'+species.seats+'座',rr(seat.x+83,seat.y+8,seat.width-110,46),39);
                    art(facilityNode,'OriginalFacilityShape',c.facilities[0],facility);art(facilityNode,'FacilityBlank',rr(755,779,14,34),rr(facility.x+30,facility.y+12,facility.width-60,41));text(facilityNode,'NativeFacility',species.facility,rr(facility.x+18,facility.y+8,facility.width-36,49),35);
                }
                semantic(row,'SpeciesName',species.title,name);semantic(seatNode,'Seats','占 '+species.seats+' 座',seat);semantic(facilityNode,'Facility',species.facility,facility);semantic(row,'Rescued','已接回 '+counts[species.id]+' 只',dest);
            });
            if(!found.length)text(list.space,'NoSpecies','完成救援，认识第一位动物伙伴',rr(85,850,680,110),43);
            const unknown=CHALLENGE_SPECIES.length-found.length,strip=group(root,'UndiscoveredSpecies',c.unknown),shown=Math.min(4,unknown);
            pieces(strip,'OriginalUnknownStrip',c.unknown,c.unknown,[c.unknownCopy,...c.questions,...(shown?[]:[c.divider])]);
            art(strip,'UnknownCopyBlank',rr(391,1468,12,45),c.unknownCopy);text(strip,'UnknownCopy',unknown?'还有'+unknown+'种动物等待发现':'七种伙伴都已相识',c.unknownCopy,34,muted);
            c.questions.forEach((r,i)=>{art(strip,'QuestionBlank-'+i,rr(804,1450,10,74),r);if(i<shown)art(strip,'Unknown-'+i,r);});
            if(!shown)art(strip,'DividerBlank',rr(404,1461,5,56),c.divider);
        }else{
            const list=scrolling('MemoriesDrawer',c.drawer,chapters.length*184);
            chapters.forEach((ch,i)=>{
                const dest=rr(16,578+i*184,820,174),row=group(list.space,'Memory-'+i,dest);art(row,'OriginalMemoryFrame',c.rows[0],dest);
                const inside=rr(dest.x+24,dest.y+10,dest.width-48,dest.height-20);clearPaper(row,'MemoryBlank',inside);
                v4Icon(row.node,ch.complete?'flag':'lock',-330,0,72,ch.complete?'#638638':'#A7986E');
                text(row,'MemoryTitle',ch.ordinal+' · '+ch.title,rr(dest.x+135,dest.y+16,630,54),39,ink,true,0);
                text(row,'MemoryProgress',ch.complete?'本章救援完成':'本章已完成 '+ch.cleared+'/'+ch.total+' 关',rr(dest.x+135,dest.y+73,630,40),29,muted,true,0);
                text(row,'MemoryStars','星星 '+ch.stars+'/'+ch.total*3,rr(dest.x+135,dest.y+119,630,34),27,muted,true,0);attachButton(row.node,()=>navigate({page:'map',chapter:i}));
            });
            art(root,'MemoryFooterBlank',rr(2,1437,10,111),c.unknown);
        }
        imageButton(root,'ContinueRescue',c.continue,'继续救援',()=>actions.play(resume));
        const more=group(root,'ViewChapterMemories',c.more);
        if(animalTab)art(more,'OriginalMore',c.more);else{art(more,'MoreBlank',rr(556,1713,22,50),c.more);text(more,'MoreTitle','装扮商店',c.more,39,muted);art(more,'OriginalUnderline',rr(307,1755,235,4),rr(307,1755,235,4));}
        semantic(more,'Label',animalTab?'查看章节纪念':'装扮商店',c.more);hit(more,()=>navigate(animalTab?{collectionTab:'memories'}:{page:'shop'}));
    }
    // Touch padding may occupy blank space, never another visible control.
    // Asymmetric anchors change only the hit rectangle, not original pixels.
    for(let i=0;i<hitAreas.length;i++)for(let j=i+1;j<hitAreas.length;j++){
        const a=hitAreas[i],b=hitAreas[j];if(a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top)continue;
        if(a.visible.y+a.visible.height<=b.visible.y){const split=(a.visible.y+a.visible.height+b.visible.y)/2;a.bottom=Math.min(a.bottom,split);b.top=Math.max(b.top,split);}
        else if(b.visible.y+b.visible.height<=a.visible.y){const split=(b.visible.y+b.visible.height+a.visible.y)/2;b.bottom=Math.min(b.bottom,split);a.top=Math.max(a.top,split);}
        else if(a.visible.x+a.visible.width<=b.visible.x){const split=(a.visible.x+a.visible.width+b.visible.x)/2;a.right=Math.min(a.right,split);b.left=Math.max(b.left,split);}
        else if(b.visible.x+b.visible.width<=a.visible.x){const split=(b.visible.x+b.visible.width+a.visible.x)/2;b.right=Math.min(b.right,split);a.left=Math.max(a.left,split);}
    }
    for(const h of hitAreas){const width=h.right-h.left,height=h.bottom-h.top,t=h.space.node.getComponent(UITransform)!;t.setContentSize(width,height);t.setAnchorPoint((h.space.x-h.left)/width,(h.bottom-h.space.y)/height);}
}

/** Actual native controls for boards 17/18/24/29. All numbers derive from the
 * lightweight catalog, never by downloading or solving the 500 missions. */
export function drawCampaignPage(parent:Node,catalog:readonly CampaignEntry[],save:ParkSave,state:CampaignView,actions:CampaignPageActions):void{
    let page:Node|undefined,stopGuard:(()=>void)|undefined,disposed=false;
    parent.once(Node.EventType.NODE_DESTROYED,()=>{disposed=true;stopGuard?.();});
    const draw=()=>{
        if(disposed||!parent.isValid||!parent.parent)return;
        stopGuard?.();stopGuard=undefined;remove(page);
        const v=viewportFor(parent),referencePage=['chapters','collection','map','shop'].includes(state.page);
        page=v4Node(parent,'CampaignV61-'+state.page,0,0,v.width,v.height);
        if(referencePage){
            const shield=v4Node(page,'PageShield',(v.left+v.right)/2,(v.top+v.bottom)/2,v.width,v.height);shield.addComponent(BlockInputEvents);
            if(state.page==='map'||state.page==='shop')drawReferenceExtrasPage(page,v,catalog,save,state,actions,drawCosmeticPreview);
            else drawReferenceCampaignPage(page,v,catalog,save,state,actions);
            const active=page;stopGuard=guardPageAssets(active,draw,{
                onReady:()=>{if(!disposed&&page===active)actions.ready?.();},
                onFailure:()=>{if(!disposed&&page===active)actions.failed?.();},
                exitLabel:'返回首页',onExit:()=>!disposed&&page===active?actions.home():false,
            });return;
        }
        const l=campaignReferenceLayout(v),{x,width:w,top,bottom,unit:s}=l,y=l.y;
        const cover=Math.max(v.width/(state.page==='map'?576:768),v.height/(state.page==='map'?1123:1664));
        const backgroundArt=uiV61Art(page,state.page==='map'?'campaign-map-scenery':'settings-scenery',(v.left+v.right)/2,(v.top+v.bottom)/2,(state.page==='map'?576:768)*cover,(state.page==='map'?1123:1664)*cover);
        const shield=v4Node(page,'PageShield',x,(v.top+v.bottom)/2,v.width,v.height);shield.addComponent(BlockInputEvents);
        if(state.page!=='chapters')uiV61Art(page,'brand-title',x,y(43),218*s,81.75*s);
        const navigate=(patch:Partial<CampaignView>)=>actions.update({...patch,notice:''});
        const text=(p:Node,name:string,value:string,cx:number,cy:number,bw:number,bh=26,size=16,bold=false,color=ink,align:0|1|2=0)=>
            v4Text(p,name,value,cx,cy,bw,bh,size,color,bold,align);
        const button=(p:Node,name:string,label:string,cx:number,cy:number,bw:number,bh:number,action:()=>void,primary=true,enabled=true,fontSize=16)=>
            v4Button(p,name,label,cx,cy,bw,bh,action,{surface:primary?'green':'paper',size:fontSize,enabled});
        const back=()=>navigate({page:'chapters'});
        v4Button(page,'Back','',x-w/2+23,Math.min(y(95),v.safeTop-23),44,44,back,{surface:'paper',icon:'back',iconOnly:true});
        function heading(title:string,at=112){
            const n=v4Plate(page!,'Heading',x,y(at),w-76,52*s,'paper',25);
            text(n,'Title',title,0,0,w-104,45*s,27*s,true,ink,1);
            v4Icon(n,'leaf',-(w-76)/2+9,-18*s,24*s,'#729E2F');
            v4Icon(n,'leaf',(w-76)/2-9,-18*s,24*s,'#729E2F');
        }
        function pill(name:string,value:string,cy:number,bw=w-56){const n=v4Plate(page!,name,x,cy,bw,31*s,'paper',14);text(n,'Label',value,0,0,bw-16,26*s,16*s,true,ink,1);return n;}
        /** Crop inside an actual rectangular window, never stretch a scene. */
        function scenic(p:Node,name:string,cx:number,cy:number,bw:number,bh:number,index=0){
            const window=v4Node(p,name,cx,cy,bw,bh);window.addComponent(Mask);
            const scale=Math.max(bw/384,bh/384);
            uiV61Art(window,'campaign-chapter-scenes',0,0,384*scale,384*scale,index%6,3,2);
            return window;
        }
        function scroll(name:string,upper:number,lower:number,contentHeight:number,initial=0):Node{
            const height=Math.max(48,upper-lower),viewport=v4Node(page!,name,x,(upper+lower)/2,w,height);
            viewport.addComponent(Mask);
            const controller=viewport.addComponent(ScrollView);controller.horizontal=false;controller.vertical=true;controller.inertia=true;controller.elastic=false;controller.cancelInnerEvents=true;
            const content=v4Node(viewport,'Content',0,height/2,w,Math.max(height,contentHeight));
            content.getComponent(UITransform)!.setAnchorPoint(.5,1);controller.content=content;
            const maximum=Math.max(0,contentHeight-height),offset=Math.max(0,Math.min(maximum,state.scroll[name]??initial));
            state.scroll[name]=offset;
            // Native ScrollView cancels a child Button click when the gesture becomes a drag.
            controller.scrollToOffset(new Vec2(0,offset),0);
            viewport.on('scrolling',()=>{if(viewport.isValid)state.scroll[name]=Math.max(0,Math.min(maximum,controller.getScrollOffset().y));});
            if(maximum>0){
                const rail=v4Node(page!,name+'Rail',x+w/2-3,(upper+lower)/2,4,height),g=rail.addComponent(Graphics);
                g.fillColor=v4Color('#D9C58E',185);g.roundRect(-2,-height/2,4,height,2);g.fill();
                const thumb=v4Node(rail,'Thumb',0,0,4,Math.max(22,height*height/contentHeight)),tg=thumb.addComponent(Graphics),th=Math.max(22,height*height/contentHeight);
                tg.fillColor=v4Color('#759A43');tg.roundRect(-2,-th/2,4,th,2);tg.fill();
                const update=()=>thumb.setPosition(0,height/2-th/2-(state.scroll[name]||0)/maximum*(height-th),0);
                viewport.on('scrolling',update);update();
            }
            return content;
        }
        const chapters=campaignChapters(catalog,save),current=campaignCurrent(catalog,save),resume=campaignResume(catalog,save);
        const chapter=chapters[Math.max(0,Math.min(chapters.length-1,state.chapter))];
        if(state.page==='map'&&chapter){
            // Board 18: genuine scene art underneath twenty independent level nodes.
            heading(chapter.ordinal+' · '+chapter.title,112);pill('ChapterStars','星星 '+chapter.stars+' / '+chapter.total*3,y(157),175*s);
            const rows=[700,879,1128,1300],cols=[108,282,449,622,790],mapTop=(v.top+v.bottom)/2+1123*cover/2;
            const mapLift=Math.max(0,bottom+100+55*s-(mapTop-1300/1751*1123*cover));
            backgroundArt.setPosition((v.left+v.right)/2,(v.top+v.bottom)/2+Math.min(mapLift,Math.max(0,(1123*cover-v.height)/2)),0);
            const next=chapterContinue(catalog,save,chapter.index);
            catalog.slice(chapter.start,chapter.end).forEach((entry,i)=>{
                const column=Math.floor(i/5)%2?4-i%5:i%5;
                const cx=(v.left+v.right)/2+(cols[column]/898-.5)*576*cover,cy=mapTop-rows[Math.floor(i/5)]/1751*1123*cover+mapLift,open=entry.index<=current;
                const count=campaignStars(entry,save),focus=entry.index===next,r=23*s;
                const n=v4Node(page!,'Level'+(entry.index+1),cx,cy,50*s,54*s),g=n.addComponent(Graphics);
                if(focus){g.fillColor=v4Color('#FFF286',150);g.circle(0,0,r+6*s);g.fill();}
                g.fillColor=v4Color('#977543');g.circle(0,-2*s,r);g.fill();
                g.fillColor=v4Color(focus?'#97C335':open?'#5F973E':'#F2D99B');g.circle(0,1*s,r);g.fill();
                g.strokeColor=v4Color(focus?'#FFF6A0':'#FFF1C6');g.lineWidth=focus?3:1.5;g.circle(0,1*s,r-1);g.stroke();
                text(n,'Number',String(entry.index+1),0,5*s,47*s,29*s,(entry.index>=99?18:22)*s,true,open?cream:muted,1);
                if(count)stars(n,0,-16*s,count,5.8*s);else if(!open)v4Icon(n,'lock',0,-14*s,13*s,'#99743F');
                if(open)attachButton(n,()=>actions.play(entry.index));
            });
            button(page,'PlayChapter',next===null?'尚未解锁':'继续第 '+(next+1)+' 关  ▶',x,bottom+94,w-57*s,56*s,()=>{if(next!==null)actions.play(next);},true,next!==null);
            button(page,'ChapterDirectory','章节目录',x,bottom+29,w*.48,43*s,()=>navigate({page:'chapters'}),false);
            if(next===null)text(page,'UnlockRequirement','完成第 '+chapter.start+' 关后开放',x,y(689),w,23,13,true,muted,1);
        } else if(state.page==='shop'){
            heading('装扮收藏');pill('Wallet','挑战金币  '+wallet(save),y(160),205*s);
            (Object.keys(categoryLabels) as CosmeticCategory[]).forEach((category,i)=>button(page!,'Category-'+category,categoryLabels[category],x+(i-1.5)*w/4,y(204),w/4-3,43*s,
                ()=>navigate({category,selected:COSMETIC_ITEMS.find(item=>item.category===category)!.id,ownedOnly:false}),category===state.category));
            const all=COSMETIC_ITEMS.filter(item=>item.category===state.category),items=state.ownedOnly?all.filter(item=>save.cosmetics?.owned.includes(item.id)):all;
            const selected=items.find(item=>item.id===state.selected)||items[0];
            const stageH=Math.min(224*s,l.height*.265),stage=v4Node(page,'CosmeticPreview',x,y(335),w,stageH);stage.addComponent(Mask);
            const scale=Math.max(w/768,stageH/512);uiV61Art(stage,'campaign-cosmetic-stage',0,0,768*scale,512*scale);
            if(selected)drawCosmeticPreview(stage,selected,0,-5*s,w*.79,stageH*.67);
            else text(stage,'NoOwned','还没有这类外观\n通关可获得挑战金币',0,0,w-34,68,18,true,ink,1);
            const panelTop=y(451),panelBottom=y(838),panel=v4Plate(page,'CosmeticDetails',x,(panelTop+panelBottom)/2,w,panelTop-panelBottom,'paper',24);
            panel.setSiblingIndex(page.children.length-1);
            if(selected){
                text(page,'CosmeticTitle',selected.title,x,y(469),w-30,36*s,27*s,true,ink,1);
                const kind=pill('CosmeticKind',state.category==='vehicle'?'基础车辆外观':categoryLabels[state.category]+'外观',y(505),171*s);
                text(page,'CosmeticRule','仅改变外观，不影响座位与设施',x,bottom+110+6.5*s,w-30,16*s,12*s,true,ink,1);
            }
            const gap=8*s,cw=(w-30*s-gap*2)/3,rowH=104*s;
            const content=scroll('ShopDrawer-'+state.category+'-'+state.ownedOnly,y(532),y(632),Math.max(1,Math.ceil(items.length/3))*rowH);
            items.forEach((item,i)=>{
                const own=!!save.cosmetics?.owned.includes(item.id),equipped=save.cosmetics?.equippedByCategory[item.category]===item.id;
                const row=v4Plate(content,'ShopItem-'+item.id,-w/2+15*s+cw/2+(i%3)*(cw+gap),-Math.floor(i/3)*rowH-rowH/2,cw,rowH-7*s,'paper',16);
                drawCosmeticPreview(row,item,0,16*s,cw-12*s,47*s);
                text(row,'ItemTitle',item.title.replace(/涂装|主题/g,''),0,-20*s,cw-6,24*s,15*s,true,ink,1);
                if(selected?.id===item.id){const g=row.addComponent(Graphics);g.strokeColor=v4Color('#79AB22');g.lineWidth=3*s;g.roundRect(-cw/2+2,-(rowH-7*s)/2+2,cw-4,rowH-11*s,14);g.stroke();v4Icon(row,'check',cw/2-10*s,rowH/2-12*s,25*s,'#3E821C');}
                attachButton(row,()=>navigate({selected:item.id}));
            });
            if(selected){
                const own=!!save.cosmetics?.owned.includes(selected.id),equipped=save.cosmetics?.equippedByCategory[selected.category]===selected.id;
                const cleared=catalog.filter(e=>save.progress.best[e.id]!==undefined).length,locked=cleared<selected.unlockAt,lacking=wallet(save)<selected.price;
                const message=state.notice||(own?'已拥有 · '+(equipped?'正在使用':'可随时切换'):locked?'完成 '+selected.unlockAt+' 关后可兑换':lacking?'金币不足，通关或提升星级可获得':'挑战金币  '+selected.price);
                const price=pill('CosmeticPrice','',bottom+142,w*.62);
                text(price,'ShopMessage',message,0,0,w*.59,30*s,message.length>17?12*s:18*s,true,ink,1);
                button(page,'ApplyCosmetic',own?(equipped?'正在使用':'使用外观'):'兑换并使用',x,bottom+78,w-72*s,57*s,()=>own?actions.equip(selected.id,selected.category):actions.purchase(selected.id),true,own?!equipped:!locked&&!lacking);
            }
            if(state.ownedOnly){
                button(page,'OwnedOnly','全部外观',x-w*.24,bottom+27,w*.43,40*s,()=>navigate({ownedOnly:false}),false);
                button(page,'DefaultAppearance','恢复默认',x+w*.24,bottom+27,w*.43,40*s,()=>actions.equip(null,state.category),false,!!save.cosmetics?.equippedByCategory[state.category]);
            }else button(page,'OwnedOnly','已有外观',x,bottom+27,w*.47,40*s,()=>navigate({ownedOnly:true}),false);
        }
        const active=page;
        stopGuard=guardPageAssets(active,draw,{
            onReady:()=>{if(!disposed&&page===active)actions.ready?.();},
            onFailure:()=>{if(!disposed&&page===active)actions.failed?.();},
            exitLabel:'返回首页',onExit:()=>!disposed&&page===active?actions.home():false,
        });
    };
    const ready=()=>{if(!disposed&&parent.isValid&&parent.parent)watchViewport(parent,draw);};
    if(uiV61Ready())ready();else void preloadUIV61().then(ready,()=>{if(!disposed)actions.failed?.();});
}

function drawCosmeticPreview(parent:Node,item:CosmeticItem,x:number,y:number,width:number,height:number):void{
    if(item.category==='vehicle'){
        illustration(parent,'actor-bus',x,y,width,height,item.bodyColor);
        const accent=v4Node(parent,'LiveryStripe',x,y-height*.19,width*.34,Math.max(3,height*.045)),g=accent.addComponent(Graphics);
        g.fillColor=v4Color(item.accentColor);g.roundRect(-width*.17,-2,width*.34,4,2);g.fill();
        if(item.effect==='postman'){
            const emblem=v4Node(parent,'PostmanEnvelope',x+width*.15,y-height*.05,width*.13,height*.24),eg=emblem.addComponent(Graphics),ew=width*.12,eh=Math.min(height*.22,ew*.72);
            eg.fillColor=v4Color('#FFF0B7');eg.strokeColor=v4Color('#D59837');eg.lineWidth=Math.max(1,width*.004);
            eg.roundRect(-ew/2,-eh/2,ew,eh,2);eg.fill();eg.stroke();eg.moveTo(-ew/2,eh/2);eg.lineTo(0,-eh*.15);eg.lineTo(ew/2,eh/2);eg.stroke();
            v4Icon(emblem,'leaf',-ew*.7,-eh*.1,eh*.8,'#A4C653');
        }
    }else{
        const n=v4Node(parent,'Cosmetic-'+item.id,x,y,width,height),g=n.addComponent(Graphics);
        g.fillColor=v4Color(item.bodyColor);g.strokeColor=v4Color(item.accentColor);g.lineWidth=Math.max(2,height*.05);
        if(item.category==='platform'){
            g.roundRect(-width*.43,-height*.32,width*.86,height*.64,8);g.fill();g.stroke();
            v4Icon(n,'bus',0,1,Math.min(height*.7,44),item.accentColor);
        }else if(item.category==='cheer'){
            for(let i=0;i<13;i++){const a=i*2.399,r=(i%3+1)*height*.13;g.fillColor=v4Color(i%2?item.bodyColor:item.accentColor);g.ellipse(Math.cos(a)*r,Math.sin(a)*r,Math.max(2,height*.06),Math.max(3,height*.09));g.fill();}
            v4Icon(n,'paw',0,-height*.08,Math.min(height*.52,36),ink);
        }else{
            g.roundRect(-width*.38,-height*.4,width*.76,height*.8,9);g.stroke();
            v4Icon(n,'paw',0,0,Math.min(height*.6,42),item.bodyColor);
            for(const side of [-1,1])v4Icon(n,'leaf',side*width*.34,-height*.24,Math.min(height*.32,22),item.accentColor);
        }
    }
}

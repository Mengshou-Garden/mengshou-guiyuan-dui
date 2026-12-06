import { Button, Graphics, Mask, Node, ScrollView, Sprite, UITransform, Vec2 } from 'cc';
import type { CampaignEntry } from '../contracts/Campaign';
import { wallet, type ParkSave } from './ParkSave';
import type { CampaignPageActions, CampaignView } from './CampaignPages';
import { COSMETIC_ITEMS, type CosmeticCategory, type CosmeticItem } from '../gameplay/core/CosmeticShopCore';
import { campaignChapters, campaignCurrent, campaignStars, chapterContinue } from './CampaignPagesModel';
import type { Viewport } from '../ui/Responsive';
import { CampaignReferenceSurface, cr, cutRemainder } from '../ui/CampaignReferenceSurface';
import { v4Color, v4Icon, v4Node, v4Text } from '../world/v4/WorldV4UIArt';
import { uiV61Art } from '../ui/UIV61Assets';
import { referencePageGate, referenceSlice } from '../ui/UIReferenceAtlas';

export const CAMPAIGN_EXTRA_PIXELS={
    map:{width:898,height:1751,brand:cr(228,49,438,156),title:cr(45,203,811,159),stars:cr(282,324,333,76),
        enter:cr(42,1487,522,147),directory:cr(587,1509,267,106),rows:[694,883,1134,1301],columns:[137,293,449,608,766]},
    shop:{width:852,height:1846,brand:cr(218,30,429,138),heading:cr(155,177,553,126),back:cr(27,205,90,90),wallet:cr(227,304,394,76),
        tabs:cr(20,386,813,106),stage:cr(0,492,852,455),details:cr(17,947,818,830),title:cr(144,944,575,85),kind:cr(302,1028,252,55),
        drawer:cr(43,1096,769,216),rule:cr(110,1323,634,64),price:cr(189,1400,476,97),apply:cr(91,1506,671,127),owned:cr(247,1647,360,84)},
} as const;

function cosmeticArtGate(parent:Node):void{
    referencePageGate(parent,'cosmetic-illustrations',{local:true});
}

export function drawReferenceExtrasPage(parent:Node,v:Viewport,catalog:readonly CampaignEntry[],save:ParkSave,state:CampaignView,actions:CampaignPageActions,
    preview:(p:Node,item:CosmeticItem,x:number,y:number,w:number,h:number)=>void):void{
    const map=state.page==='map',spec=map?CAMPAIGN_EXTRA_PIXELS.map:CAMPAIGN_EXTRA_PIXELS.shop,s=new CampaignReferenceSurface(parent,map?'reference-18':'reference-29',spec.width,spec.height,v);
    const full=cr(0,0,spec.width,spec.height),navigate=(patch:Partial<CampaignView>)=>actions.update({...patch,notice:''});
    const margin=v4Node(parent,'ReferenceMargins',(v.left+v.right)/2,(v.top+v.bottom)/2,v.width,v.height),mg=margin.addComponent(Graphics);mg.fillColor=v4Color('#214C32');mg.rect(-v.width/2,-v.height/2,v.width,v.height);mg.fill();margin.setSiblingIndex(0);
    if(map){
        const p=CAMPAIGN_EXTRA_PIXELS.map,chapters=campaignChapters(catalog,save),chapter=chapters[Math.max(0,Math.min(chapters.length-1,state.chapter))];if(!chapter)return;
        const current=campaignCurrent(catalog,save),next=chapterContinue(catalog,save,chapter.index);
        const levels=catalog.slice(chapter.start,chapter.end).map((e,i)=>{const col=Math.floor(i/5)%2?4-i%5:i%5;return{entry:e,index:i,r:cr(p.columns[col]-61,p.rows[Math.floor(i/5)]-59,122,121)};});
        s.pieces('OriginalMapBackdrop',full,[p.brand,p.title,p.stars,p.enter,p.directory,...levels.map(q=>q.r)]);
        s.art('Brand',p.brand);s.art('Heading',p.title);s.art('ChapterStars',p.stars);
        s.value('Title',chapter.ordinal+' · '+chapter.title,'第一章 · 迷路动物站',cr(116,231,666,85),cr(120,318,660,10),58);
        s.value('Stars','星星'+chapter.stars+'/'+chapter.total*3,'星星6/60',cr(395,336,190,48),cr(394,379,190,8),40);
        for(const {entry,index,r} of levels){
            const count=campaignStars(entry,save),open=entry.index<=current,focus=entry.index===next,expected=index<2?3:0,originalState=index<2?'done':index===2?'focus':'locked',status=focus?'focus':open?'done':'locked';
            const original=originalState===status&&count===expected,source=original?r:levels[status==='focus'?2:status==='done'?0:3].r;
            const n=s.node('Level'+(entry.index+1),r);referenceSlice(n,'reference-18',r,0,0,r.width,r.height,{name:'OriginalLevelFrame'});
            if(!original){
                // Keep the scenery belonging to this map position; only the
                // circular control is replaced when its saved state changes.
                // The RGBA silhouette already owns the soft circular edge.
                // A second native stencil would discard its partial pixels.
                const disk=v4Node(n,'StateDisk',0,0,122,121);
                referenceSlice(disk,'reference-18',source,0,0,r.width,r.height,{name:'ActualLevelFrame',alpha:{radius:60.5}});
            }
            const changedNumber=!original||entry.index!==index;
            if(changedNumber)referenceSlice(n,'reference-18',cr(source.x+40,source.y+25,4,45),0,10,82,55,{name:'NumberClear'});
            const nativeNumber=v4Text(n,'Number',String(entry.index+1),0,10,96,57,46,status==='done'?'#FFF5DD':'#214E25',true,1);nativeNumber.node.active=changedNumber;
            if(status==='done'&&count!==3){
                referenceSlice(n,'reference-18',cr(source.x+29,source.y+63,6,29),0,-36,91,34,{name:'StarsClear'});
                const stateNode=v4Node(n,'ActualStars',0,-36,98,34);
                for(let j=0;j<count;j++)v4Icon(stateNode,'star',(j-(count-1)/2)*25,0,27,'#FFD44E');
            }
            if(open){n.addComponent(Button).transition=0;n.on(Button.EventType.CLICK,()=>actions.play(entry.index));}
        }
        s.button('PlayChapter',p.enter,next===null?'尚未解锁':'进入第'+(next+1)+'关',()=>{if(next!==null)actions.play(next);},next!==null,true,p.enter,undefined,true);
        s.value('PlayChapterNumber',next===null?'尚未解锁':'进入第'+(next+1)+'关','进入第3关',cr(117,1516,382,83),cr(112,1517,20,82),66,'#FFF8DB');
        s.button('ChapterDirectory',p.directory,'章节目录',()=>navigate({page:'chapters'}),true,true,p.directory,undefined,true);
        if(next===null)s.text('UnlockRequirement','完成第 '+chapter.start+' 关后开放',cr(191,1405,520,57),36);
        return;
    }
    const p=CAMPAIGN_EXTRA_PIXELS.shop,labels:Record<CosmeticCategory,string>={vehicle:'车辆',platform:'站台',cheer:'欢呼',frame:'相框'},categories=Object.keys(labels) as CosmeticCategory[];
    const itemArt=(parent:Node,item:CosmeticItem,x:number,y:number,w:number,h:number)=>{
        const index=COSMETIC_ITEMS.findIndex(row=>row.id===item.id);
        // Measured nontransparent bounds keep all generated silhouettes the
        // same visual size without stretching them or cropping their artwork.
        const bounds=[[0,0,512,288],[88,33,353,206],[80,34,357,202],[61,35,356,204],[111,46,319,185],[124,65,269,163],[128,60,260,159],[138,63,256,146],[76,104,361,138],[77,102,358,128],[126,15,264,250],[128,35,258,204]][index];
        const scale=Math.min(w/(bounds?.[2]||512),h/(bounds?.[3]||288))*.98;
        if(index>0)uiV61Art(parent,'cosmetic-illustrations',x-(bounds[0]+bounds[2]/2-256)*scale,y+(bounds[1]+bounds[3]/2-144)*scale,512*scale,288*scale,index,4,3);
        else preview(parent,item,x,y,w,h);
    };
    s.pieces('OriginalShopBackdrop',full,[p.brand,p.heading,p.back,p.wallet,p.tabs,p.stage,p.details]);
    s.art('Brand',p.brand);s.art('Heading',p.heading);s.button('Back',p.back,'返回收藏',()=>navigate({page:'collection'}),true,true,p.back,undefined,true);
    s.art('Wallet',p.wallet);s.value('WalletValue',String(wallet(save)),'180',cr(496,319,82,47),cr(572,318,14,51),40);
    s.art('CategoryTabs',p.tabs);
    categories.forEach((category,i)=>{
        const r=cr(31+i*199,396,i===3?193:199,83),chosen=category===state.category;
        if(state.category!=='vehicle'){
            s.clear('CategoryBase-'+category,r,cr(273,467,148,8));
            if(chosen){const n=s.node('CategorySelected-'+category,r),g=n.addComponent(Graphics);g.fillColor=v4Color('#407A0B');g.roundRect(-r.width/2,-r.height/2,r.width,r.height,38);g.fill();}
            s.text('CategoryName-'+category,labels[category],r,46,chosen?'#FFF8DB':'#214E25');
        }
        s.button('Category-'+category,r,labels[category],()=>navigate({category,selected:COSMETIC_ITEMS.find(x=>x.category===category)!.id,ownedOnly:false}),true,false);
    });
    const all=COSMETIC_ITEMS.filter(item=>item.category===state.category),items=state.ownedOnly?all.filter(item=>save.cosmetics?.owned.includes(item.id)):all,selected=items.find(item=>item.id===state.selected)||items[0];
    if(selected?.id==='forest-postman')s.art('CosmeticPreview',p.stage);
    else{
        const stage=s.node('CosmeticPreview',p.stage);stage.addComponent(Mask);uiV61Art(stage,'campaign-cosmetic-stage',0,0,p.stage.width,p.stage.height);
        if(selected){itemArt(stage,selected,0,0,650,330);cosmeticArtGate(stage);}else v4Text(stage,'NoOwned','还没有这类外观\n通关可获得挑战金币',0,0,650,145,42,'#214E25',true,1);
    }
    const selectedBadge=cr(236,1080,62,59);
    s.pieces('OriginalDetails',p.details,[p.title,p.kind,p.drawer,p.rule,p.price,p.apply,p.owned,selectedBadge]);
    s.clear('SelectionBadgePaper',selectedBadge,cr(25,1080,12,59));
    s.art('CosmeticTitleArtwork',p.title);s.art('CosmeticKind',p.kind);s.art('CosmeticRule',p.rule);
    s.value('CosmeticTitle',selected?.title||'外观收藏','森林邮差涂装',cr(211,950,443,77),cr(207,1020,455,7),57);
    s.value('Kind',state.category==='vehicle'?'普通车外观':labels[state.category]+'外观','普通车外观',cr(327,1038,208,35),cr(318,1037,10,38),34,'#FFF7D7');
    const draw=s.node('ShopDrawer-'+state.category+'-'+state.ownedOnly,p.drawer),drawerMask=draw.addComponent(Mask);drawerMask.type=Mask.Type.GRAPHICS_STENCIL;
    const drawerClip=draw.getComponent(Graphics)||draw.addComponent(Graphics);drawerClip.clear();drawerClip.fillColor=v4Color('#FFFFFF');drawerClip.rect(-p.drawer.width/2,-p.drawer.height/2,p.drawer.width,p.drawer.height+18);drawerClip.fill();
    const scroll=draw.addComponent(ScrollView);scroll.horizontal=false;scroll.vertical=true;scroll.inertia=true;scroll.elastic=false;scroll.cancelInnerEvents=true;
    const rowH=216,contentH=Math.max(rowH,Math.ceil(items.length/3)*rowH),content=v4Node(draw,'Content',-p.drawer.width/2,p.drawer.height/2,p.drawer.width,contentH);content.getComponent(UITransform)!.setAnchorPoint(0,1);scroll.content=content;
    const key=draw.name,max=Math.max(0,contentH-p.drawer.height);scroll.scrollToOffset(new Vec2(0,Math.min(max,state.scroll[key]||0)),0);draw.on('scrolling',()=>state.scroll[key]=Math.max(0,Math.min(max,scroll.getScrollOffset().y)));
    s.clear('DrawerBase',p.drawer,cr(23,1118,17,172));s.root.getChildByName('DrawerBase')?.setSiblingIndex(Math.max(0,s.root.children.indexOf(draw)-1));
    items.forEach((item,i)=>{
        const source=cr(i%3===0?47:i%3===1?307:562,1098,246,209),cx=123+i%3*257,cy=-105-Math.floor(i/3)*rowH,n=v4Node(content,'ShopItem-'+item.id,cx,cy,246,209);
        referenceSlice(n,'reference-29',cr(307,1098,246,209),0,0,246,209,{name:'OriginalItemCard',alpha:{radius:31}});
        const blank=v4Node(n,'ClearItem',0,0,226,184),g=blank.addComponent(Graphics);g.fillColor=v4Color('#FFF0CF');g.roundRect(-113,-92,226,184,24);g.fill();
        if(item.id==='forest-postman'){
            const thumb=cr(65,1120,216,121);cutRemainder(thumb,[selectedBadge]).forEach((part,j)=>referenceSlice(n,'reference-29',part,part.x+part.width/2-thumb.x-thumb.width/2,23-(part.y+part.height/2-thumb.y-thumb.height/2),part.width,part.height,{name:'OriginalPostman'+j}));
        }
        else itemArt(n,item,0,23,218,122);
        v4Text(n,'ItemTitle',item.title.replace(/涂装|主题/g,''),0,-65,231,44,33,'#214E25',true,1);
        if(selected?.id===item.id){
            const edge=v4Node(n,'SelectedItemOutline',0,0,246,209),outline=edge.addComponent(Graphics);outline.strokeColor=v4Color('#79AB22');outline.lineWidth=5;outline.roundRect(-120,-101,240,202,31);outline.stroke();
            const badge=v4Node(n,'SelectedItemBadge',102,90,57,57);referenceSlice(badge,'reference-29',cr(240,1082,57,57),0,0,57,57,{name:'OriginalSelectedCircle',alpha:{radius:28.5}});
        }
        n.addComponent(Button).transition=0;n.on(Button.EventType.CLICK,()=>navigate({selected:item.id}));
    });
    if(items.some(item=>item.id!=='forest-postman'))cosmeticArtGate(draw);
    s.art('CosmeticPrice',p.price);
    if(selected){
        const own=!!save.cosmetics?.owned.includes(selected.id),equipped=save.cosmetics?.equippedByCategory[selected.category]===selected.id,cleared=catalog.filter(e=>save.progress.best[e.id]!==undefined).length,locked=cleared<selected.unlockAt,lacking=wallet(save)<selected.price;
        const message=state.notice||(own?'已拥有 · '+(equipped?'正在使用':'可随时切换'):locked?'完成 '+selected.unlockAt+' 关后可兑换':lacking?'金币不足，通关或提升星级可获得':'挑战金币  '+selected.price);
        s.value('ShopMessage',message,'挑战金币  40',cr(338,1416,282,58),cr(334,1472,281,8),message.length>18?24:message.length>10?30:48);
        const label=own?(equipped?'正在使用':'使用外观'):'兑换并使用';s.button('ApplyCosmetic',p.apply,label,()=>own?actions.equip(selected.id,selected.category):actions.purchase(selected.id),own?!equipped:!locked&&!lacking,true,p.apply,undefined,true);
        s.value('ApplyLabel',label,'兑换并使用',cr(220,1530,420,83),cr(155,1536,22,80),66,'#FFF8DB');
    }else{s.clear('NoSelectionPrice',p.price,cr(34,1385,14,220));s.clear('NoSelectionAction',p.apply,cr(34,1385,14,220));}
    if(state.ownedOnly){
        // This variant replaces one centered action with two smaller ones.
        // Fill the old hole and both new destinations with the neighbouring
        // blank paper at the same source rows, never the old button face.
        s.clear('OwnedActionsPaper',cr(162,1647,528,84),cr(199,1647,16,84));
        const left=cr(162,1655,249,76),right=cr(441,1655,249,76);s.button('OwnedOnly',left,'全部外观',()=>navigate({ownedOnly:false}),true,true,p.owned);s.value('OwnedLabel','全部外观','已有外观',cr(184,1667,209,48),cr(274,1715,292,8),40);
        s.button('DefaultAppearance',right,'恢复默认',()=>actions.equip(null,state.category),!!save.cosmetics?.equippedByCategory[state.category],true,p.owned);s.clear('DefaultBlank',cr(456,1666,217,50),cr(274,1715,292,8));s.text('DefaultLabel','恢复默认',cr(456,1666,217,50),40);
    }else s.button('OwnedOnly',p.owned,'已有外观',()=>navigate({ownedOnly:true}),true,true,p.owned,undefined,true);
}

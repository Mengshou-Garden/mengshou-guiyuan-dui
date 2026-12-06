import {BlockInputEvents,Button,Graphics,Mask,Node,ScrollView,UITransform,Vec2} from 'cc';
import type {WorldV4HUDFrame,WorldV4HUDActions,WorldV4Panel} from '../v4/WorldV4HUD';
import {v4Button,v4Color,v4Icon,v4Node,v4Plate,v4Text} from '../v4/WorldV4UIArt';
import {referenceLayout,referencePageGate,referenceSlice,type ReferenceBoard,type ReferenceRect} from '../../ui/UIReferenceAtlas';
import {roundedReferencePolygon,type ReferenceAlphaShape} from '../../ui/ReferenceAlphaSpec';
import {viewportFor} from '../../ui/Responsive';
import {lifeArt,lifeCheck,lifeOutline,lifePanelView,lifePortraitWindow,lifeScenery} from './LifeV61Layout';
import {getLifeObjective} from './LifeCore';
import {LIFE_ANIMALS,LIFE_BUILDINGS,LIFE_ITEMS,LIFE_SIDE_QUESTS} from './LifeContent';
import {getLifeEpilogue} from './LifeNarrative';
import {lifeItemUseTarget} from './LifeSession';
import {resolveLifeTarget} from './LifeServicePoints';
import {LIFE_R5_REFERENCE_PIXELS,lifeBlankPaperSource} from './LifeReferenceR5';
import {STORY_REFERENCE_PIXELS} from './LifeReferenceStoryPanels';

const INK='#173F0C',MUTED='#716B43';
const R=(x:number,y:number,width:number,height:number):ReferenceRect=>({x,y,width,height});
const sameRect=(a:ReferenceRect,b:ReferenceRect)=>a.x===b.x&&a.y===b.y&&a.width===b.width&&a.height===b.height;
export const LIFE_CORE_REFERENCE_PIXELS={
    life:{width:830,height:1895,back:R(36,179,78,77),heading:R(202,144,436,141),tabs:[R(44,338,256,96),R(307,347,228,84),R(549,346,232,85)],body:R(29,465,770,1230),hero:R(30,466,767,376),steps:R(80,879,686,303),materials:R(44,1209,743,207),primary:R(88,1463,652,119),story:R(336,1601,161,48),nav:R(16,1729,798,145)},
    dialogue:{width:830,height:1895,back:R(28,36,84,78),skip:R(124,40,122,65),scene:R(0,116,830,987),sheet:R(8,1103,815,672),speaker:R(203,1137,430,105),copy:R(67,1266,704,152),primary:R(69,1463,693,122),secondary:R(87,1619,655,101)},
    care:{width:852,height:1846,back:R(46,48,88,83),heading:R(252,58,347,129),tabs:[R(26,289,278,85),R(307,289,263,85),R(576,289,253,85)],tabRail:R(20,282,817,101),cards:[R(14,405,826,306),R(14,721,826,297),R(14,1026,826,301)],note:R(32,1353,780,154),primary:R(24,1529,806,121),nav:R(25,1670,804,146)},
    animal:{width:899,height:1750,back:R(27,118,90,90),heading:R(123,113,591,111),health:R(570,226,286,92),doctor:R(121,699,158,59),body:R(10,793,877,741),records:R(61,1167,780,103),primary:R(90,1299,722,130),used:R(322,1450,263,51),nav:R(45,1570,814,155)},
    inventory:{width:852,height:1846,back:R(18,141,89,87),heading:R(230,90,393,169),tabs:R(13,480,828,98),grid:R(9,597,834,525),detail:R(9,1135,834,540),primary:R(56,1463,742,109),nav:R(22,1688,809,141)},
    homestead:{width:852,height:1846,back:R(33,143,88,83),heading:R(254,102,337,133),summary:R(18,281,818,99),body:R(13,402,826,1245),main:R(13,402,826,787),secondary:R(14,1198,825,214),tertiary:R(14,1421,825,226),primary:R(90,992,675,115),nav:R(29,1667,798,144)},
} as const;

function subtract(base:ReferenceRect,holes:readonly ReferenceRect[]):ReferenceRect[]{
    let list=[base];
    for(const c of holes){const next:ReferenceRect[]=[];for(const r of list){const x=Math.max(r.x,c.x),y=Math.max(r.y,c.y),right=Math.min(r.x+r.width,c.x+c.width),bottom=Math.min(r.y+r.height,c.y+c.height);
        if(x>=right||y>=bottom){next.push(r);continue;}
        if(y>r.y)next.push(R(r.x,r.y,r.width,y-r.y));if(bottom<r.y+r.height)next.push(R(r.x,bottom,r.width,r.y+r.height-bottom));
        if(x>r.x)next.push(R(r.x,y,x-r.x,bottom-y));if(right<r.x+r.width)next.push(R(right,y,r.x+r.width-right,bottom-y));
    }list=next;}return list;
}
function tap(n:Node,callback:()=>void,enabled=true):Node{const b=n.addComponent(Button);b.transition=Button.Transition.NONE;b.interactable=enabled;n.addComponent(BlockInputEvents);n.on(Button.EventType.CLICK,()=>{if(b.interactable)callback();});return n;}

/** Children keep original top-left board coordinates even inside scroll views.
 * Every control owns its source crop. The backdrop has corresponding holes. */
class Board {
    readonly page:Node;private origins=new WeakMap<Node,{x:number;y:number}>();
    constructor(parent:Node,readonly board:ReferenceBoard,readonly width:number,readonly height:number,readonly panel:string){
        const v=viewportFor(parent);
        // Dialogue has two touch controls at the very top of the board.
        // Fit that composition between safe insets so its navigation stays visible.
        const bounds=panel==='dialogue'
            ? {...v,top:v.safeTop,bottom:v.safeBottom,height:v.safeTop-v.safeBottom}
            : v;
        const l=referenceLayout(bounds,width,height);
        const surround=v4Node(parent,'ReferenceSurround-'+panel,0,0,v.width,v.height),g=surround.addComponent(Graphics);g.fillColor=v4Color('#173F2B');g.rect(v.left,v.bottom,v.width,v.height);g.fill();
        this.page=v4Node(surround,'V61Page-'+panel,l.x(width/2),l.y(height/2),width,height);this.page.setScale(l.scale,l.scale,1);this.origins.set(this.page,{x:width/2,y:height/2});
        const shield=v4Node(this.page,'PageShield',0,0,v.width/l.scale,v.height/l.scale);shield.addComponent(BlockInputEvents);
    }
    at(p:Node,r:ReferenceRect){const o=this.origins.get(p)||{x:this.width/2,y:this.height/2};return{x:r.x+r.width/2-o.x,y:o.y-r.y-r.height/2};}
    node(p:Node,name:string,r:ReferenceRect):Node{const a=this.at(p,r),n=v4Node(p,name,a.x,a.y,r.width,r.height);this.origins.set(n,{x:r.x+r.width/2,y:r.y+r.height/2});return n;}
    register(n:Node,r:ReferenceRect):void{this.origins.set(n,{x:r.x+r.width/2,y:r.y+r.height/2});}
    cut(p:Node,name:string,r:ReferenceRect,source=r,insets?:number,alpha?:ReferenceAlphaShape):Node{const a=this.at(p,r);return referenceSlice(p,this.board,source,a.x,a.y,r.width,r.height,{name,alpha,restoreCorners:!!alpha&&sameRect(r,source),...(insets===undefined?{}:{insetLeft:insets,insetRight:insets,insetTop:insets,insetBottom:insets})});}
    cutFrom(p:Node,name:string,board:ReferenceBoard,r:ReferenceRect,source=r,alpha?:ReferenceAlphaShape):Node{const a=this.at(p,r);return referenceSlice(p,board,source,a.x,a.y,r.width,r.height,{name,alpha,restoreCorners:!!alpha&&sameRect(r,source)});}
    round(p:Node,name:string,r:ReferenceRect,source=r,radius=Math.min(source.width,source.height)/2):Node{return this.cut(p,name,r,source,undefined,{radius});}
    /** A state skin may come from another tab/row. Fill the destination's
     * rectangular paper hole before placing its transparent foreground; never
     * move the source tab's surrounding artwork to the new position. */
    destinationPaper(p:Node,name:string,r:ReferenceRect,source:ReferenceRect):void{
        if(!sameRect(r,source))this.cut(p,name,r);
    }
    paper(p:Node,name:string,r:ReferenceRect,source:ReferenceRect,radius:number):Node{
        const polygon=roundedReferencePolygon(r,radius).map(([x,y])=>[source.x+(x-r.x)*source.width/r.width,source.y+(y-r.y)*source.height/r.height] as const);
        return this.cut(p,name,r,source,undefined,{polygon,rasterSize:[r.width,r.height]});
    }
    bits(p:Node,name:string,r:ReferenceRect,holes:readonly ReferenceRect[]=[],alpha?:ReferenceAlphaShape):void{
        // Each tile uses the entire card's contour. Rounding every tile would
        // leave holes along otherwise straight internal joins.
        subtract(r,holes).forEach((s,i)=>{const x=Math.max(r.x,s.x-.6),y=Math.max(r.y,s.y-.6),right=Math.min(r.x+r.width,s.x+s.width+.6),bottom=Math.min(r.y+r.height,s.y+s.height+.6);this.cut(p,name+'-'+i,R(x,y,right-x,bottom-y),undefined,undefined,alpha);});
    }
    text(p:Node,name:string,value:string,r:ReferenceRect,size=40,color=INK,bold=true,align:0|1|2=1){const a=this.at(p,r);return v4Text(p,name,value,a.x,a.y,r.width,r.height,size,color,bold,align);}
    replace(p:Node,name:string,value:string,r:ReferenceRect,blank:ReferenceRect,size=40,color=INK,align:0|1|2=1){this.cut(p,name+'Paper',r,blank);return this.text(p,name,value,r,size,color,true,align);}
    /** The objective's paper fades into an illustration. A hard rectangular
     * texture patch would repeat scenery. Rebuild only the writable paper wash
     * from measured source colours, with a soft edge outside its lettering. */
    objectivePaper(p:Node):void{
        const r=R(48,555,410,211),n=this.node(p,'ObjectiveTextPaper',r),g=n.addComponent(Graphics);
        // Nested overlapping paths avoid the cracks produced by separately
        // antialiased grid cells, while keeping the old lettering fully hidden.
        for(let i=0;i<24;i++){const t=i/23,x=20*t,y=25*t,w=r.width-83*t,h=r.height-66*t;g.fillColor=v4Color('#FCF0D2',i===23?255:27);g.roundRect(-r.width/2+x,r.height/2-y-h,w,h,42-34*t);g.fill();}
    }
    button(p:Node,name:string,r:ReferenceRect,source:ReferenceRect,run:()=>void,label?:string,sample?:string,enabled=true,green=true,capsule=false):Node{
        const n=this.node(p,name,r),surface=capsule?this.node(n,'ButtonSurface',r):n;
        this.round(surface,'OriginalButton',r,source);
        if(label!==undefined&&label!==sample){
            const mx=Math.min(35,r.width*.10),my=Math.min(18,r.height*.18),dest=R(r.x+mx,r.y+my,r.width-mx*2,r.height-my*2);
            // Only the writable face is cleared. The source's painted gold
            // rim, curved ends and shadow stay on the untouched artwork below.
            const content=this.node(surface,'ActionLabelContent',dest),clip=content.addComponent(Mask);clip.type=Mask.Type.GRAPHICS_RECT;
            if(source.width/source.height>3.8){
                const sourceY=source.y+my*source.height/r.height,sourceHeight=source.height*(r.height-2*my)/r.height;
                this.cut(content,'ActionLabelPaper',dest,R(source.x+source.height*.75,sourceY,5,sourceHeight));
                this.text(content,'ActionLabel',label,dest,Math.min(54,r.height*.47),green?'#FFF9DF':INK);
            }else{
                // Short tabs have less blank area beside their baked labels.
                const blank=R(source.x+source.width-21,source.y+source.height*.32,5,source.height*.36);
                this.replace(content,'ActionLabel',label,dest,blank,Math.min(54,r.height*.47),green?'#FFF9DF':INK);
            }
        }
        return tap(n,run,enabled);
    }
    scroll(name:string,r:ReferenceRect,height:number){const viewport=this.node(this.page,name,r);viewport.addComponent(Mask);const sv=viewport.addComponent(ScrollView);sv.horizontal=false;sv.vertical=true;sv.elastic=false;sv.inertia=true;
        const content=v4Node(viewport,'ScrollableContent',0,r.height/2,r.width,height);content.getComponent(UITransform)!.setAnchorPoint(.5,1);sv.content=content;this.origins.set(content,{x:r.x+r.width/2,y:r.y});return{content,sv,viewport};}
    nav(r:ReferenceRect,open:(panel:WorldV4Panel)=>void){const n=this.node(this.page,'LifeNavigation',r),alpha={polygon:roundedReferencePolygon(r,r.height/2)};['life','care','homestead','inventory'].forEach((id,i)=>{const cell=R(r.x+r.width*i/4,r.y,r.width/4,r.height),button=this.node(n,'Tab-'+id,cell),bleed=R(cell.x-(i?0.6:0),cell.y,cell.width+(i?0.6:0)+(i<3?0.6:0),cell.height);this.cut(button,'OriginalNavPiece',bleed,undefined,undefined,alpha);tap(button,()=>open(id as WorldV4Panel));});}
    finish(){referencePageGate(this.page,this.board);}
}

/** Six original-image page families. Presentation never writes game state. */
export function buildLifeReferenceCorePanel(parent:Node,f:WorldV4HUDFrame,actions:WorldV4HUDActions):boolean{
    if(!f.lifeView||!['life','dialogue','care','animal','inventory','homestead'].includes(f.panel)||f.panel==='dialogue'&&f.lifeView.storyChoice)return false;
    const state=f.lifeView,life=state.life,o=getLifeObjective(life),view=lifePanelView(parent.parent||parent);
    const key=f.panel as keyof typeof LIFE_CORE_REFERENCE_PIXELS,ids={life:'06',dialogue:'07',care:'08',animal:'09',inventory:'11',homestead:'12'};
    const zhouDialogue=key==='dialogue'&&(o?.step.npc||'周伯')==='周伯';
    const foodItems=new Set(['rabbit-feed','monkey-feed','penguin-feed','vegetables','water']);
    const inventoryItems=LIFE_ITEMS.filter(i=>(life.inventory[i.id]||0)>0&&(view.inventory==='all'||view.inventory==='food'&&foodItems.has(i.id)||view.inventory==='material'&&!foodItems.has(i.id)));
    const emptyInventory=key==='inventory'&&inventoryItems.length===0;
    const c=zhouDialogue?LIFE_R5_REFERENCE_PIXELS.dialogue:LIFE_CORE_REFERENCE_PIXELS[key];
    const board:ReferenceBoard=zhouDialogue?'reference-r5-dialogue-zhou':emptyInventory?'reference-r5-inventory-empty':('reference-'+ids[key]) as ReferenceBoard;
    const b=new Board(parent,board,c.width,c.height,key),p=b.page;
    const act=(id:string)=>{actions.tap?.();actions.action(id);},open=(panel:WorldV4Panel)=>{actions.tap?.();actions.panel(panel);};
    const redraw=()=>{const holder=p.parent;holder?.removeFromParent();holder?.destroy();buildLifeReferenceCorePanel(parent,f,actions);};
    const native=(owner:Node,id:string,value:string,r:ReferenceRect,run:()=>void,enabled=true,green=true)=>{const a=b.at(owner,r),n=v4Button(owner,id,value,a.x,a.y,r.width,r.height,run,{surface:green?'green':'paper',size:Math.min(42,r.height*.4),enabled}).node;n.addComponent(BlockInputEvents);return n;};
    const note=(owner:Node,name:string,value:string,r:ReferenceRect,size=37)=>b.text(owner,name,value,r,size,INK,true,0);
    const finish=()=>{b.finish();return true;};

    if(key==='life'){
        const q=LIFE_CORE_REFERENCE_PIXELS.life,blank=R(58,1421,700,17);
        b.bits(p,'OriginalBackdrop',R(0,0,q.width,q.height),[q.back,q.heading,...q.tabs,q.body,q.nav]);
        tap(b.round(p,'CloseLifePanel',q.back),()=>open('none'));b.cut(p,'PageHeading',q.heading);b.nav(q.nav,open);
        ['main','side','today'].forEach((id,i)=>{const r=q.tabs[i],initial=view.tasks==='main',source=initial?r:view.tasks===id?q.tabs[0]:q.tabs[i===0?1:i];
            b.destinationPaper(p,'TaskTabPaper-'+id,r,source);
            const node=b.button(p,'TaskTabs-'+id,r,source,()=>{view.tasks=id as typeof view.tasks;redraw();},['主线','支线','今日'][i],initial?['主线','支线','今日'][i]:view.tasks===id?'主线':['支线','支线','今日'][i],true,view.tasks===id);node.name='TaskTabs-'+id;});
        const sc=b.scroll('PageScroll',q.body,view.tasks==='main'?q.body.height:view.tasks==='side'?LIFE_SIDE_QUESTS.length*390+35:1300),content=sc.content;
        if(view.tasks!=='main'){
            b.cut(content,'TaskBlankBody',q.body,blank);
            if(view.tasks==='side')LIFE_SIDE_QUESTS.forEach((quest,i)=>{const saved=life.sideQuests[quest.id],index=saved?.stepIndex||0,done=!!saved?.completed||index>=quest.steps.length,unlocked=life.flags.includes(quest.unlockFlag),step=quest.steps[Math.min(index,quest.steps.length-1)],r=R(45,475+i*390,741,367),a=b.at(content,r),n=v4Plate(content,'Story-'+quest.id,a.x,a.y,r.width,r.height,'paper',38);b.register(n,r);
                lifeArt(n,'npc',step.npc,-265,95,152);b.text(n,'Title',quest.title,R(224,r.y+15,525,62),47);b.text(n,'StoryStatus',done?'已写下结尾':unlocked?'第 '+(index+1)+' / '+quest.steps.length+' 步':'等待相遇',R(224,r.y+80,525,45),32,MUTED);note(n,'StoryDialogue',done?step.outcome:unlocked?step.dialogue:quest.description,R(72,r.y+141,687,104),32);native(n,'life:side:'+quest.id,done?'这段故事已完成':unlocked?step.verb:'继续主线后相遇',R(74,r.y+266,683,75),()=>act('life:side:'+quest.id),unlocked&&!done);});
            else{const r=R(45,477,741,180),a=b.at(content,r),summary=v4Plate(content,'TodaySummary',a.x,a.y,r.width,r.height,'paper',35);v4Text(summary,'Day','园区第 '+life.day+' 天',0,38,690,64,48,INK,true,1);v4Text(summary,'Summary','已安顿 '+LIFE_ANIMALS.filter(a=>life.animals[a.id].rescued).length+' 位住客 · 已建成 '+LIFE_BUILDINGS.filter(d=>life.buildings[d.id].complete).length+' 处设施',0,-40,690,60,34,INK,false,1);
                const links=[['care','照顾伙伴','paw'],['homestead','建设家园','hammer'],['farm','看看菜畦','leaf'],['business','安排开园','camp'],['map','归园地图','map'],['shop','小镇采购','box'],['npcs','朋友的行程','paw'],['journal','翻看归园日记','book']];
                links.forEach(([panel,label,icon],i)=>{const rr=R(45+(i%2)*378,694+Math.floor(i/2)*230,363,208),at=b.at(content,rr),n=v4Plate(content,'Today-'+i,at.x,at.y,rr.width,rr.height,'paper',35);v4Icon(n,icon,0,38,72);v4Text(n,'Label',label,0,-48,330,65,39,INK,true,1);tap(n,()=>act('panel:'+panel));});}
            return finish();
        }
        b.bits(content,'ObjectiveBody',q.body,[q.hero,q.steps,q.materials,q.primary,q.story],{polygon:roundedReferencePolygon(q.body,52)});
        const hero=b.node(content,'CurrentObjective',q.hero);b.round(hero,'OriginalHero',q.hero,q.hero,55);
        b.objectivePaper(hero);
        b.text(hero,'Title',o?.chapter.title.replace(/^\d+\s*·\s*/,'')||'这座园，由你照顾',R(74,578,325,90),48,INK,true,0);
        b.text(hero,'Reason',o?.step.label||'亲手留下的变化，都在园里。',R(74,670,325,65),34,INK,true,0);
        const steps=b.node(content,'ObjectiveSteps',q.steps),rs=[R(166,879,600,80),R(166,990,598,82),R(166,1103,597,80)],marks=[R(81,883,75,76),R(81,993,75,79),R(81,1104,75,74)];
        b.bits(steps,'StepSpine',q.steps,[...rs,...marks]);
        if(o)o.chapter.steps.forEach((s,i)=>{const done=life.completedSteps.includes(s.id),current=s.id===o.step.id,r=rs[i],source=current?rs[1]:rs[0],row=b.node(steps,current?'CurrentStepHighlight':'StepRow-'+i,r);
            b.destinationPaper(row,'StepRowPaper-'+i,r,source);
            b.cut(row,'OriginalStepRow',r,source,35,{radius:source.height/2});b.replace(row,'StepTitle-'+i,s.label,R(r.x+32,r.y+6,r.width-61,r.height-12),R(source.x+18,source.y+13,10,source.height-26),43,current?INK:done?'#315828':'#7F855D',0);
            const m=b.node(steps,'StepCheck-'+i,marks[i]),markSource=done?marks[0]:current?marks[1]:marks[2];
            b.destinationPaper(m,'StepCheckPaper-'+i,marks[i],markSource);
            b.round(m,done?'Tick':current?'CurrentStepDot':'LockedStep',marks[i],markSource);});
        else{b.cut(steps,'EndingPaper',q.steps,blank);note(steps,'Ending','三位伙伴有了各自的家。\n修好的桥、菜畦和朋友的故事，\n都留在这座园里。',R(118,901,600,244),43);}
        const materials=b.node(content,'ObjectiveMaterials',q.materials);b.round(materials,'OriginalMaterials',q.materials,q.materials,51);
        const op=o?.step.operation;let item='',copy=o?'当前目标：\n'+o.step.label:'去看看朋友们，\n继续今天的生活。';
        if(op?.type==='build'){const def=LIFE_BUILDINGS.find(d=>d.id===op.buildingId),stage=def?.stages[life.buildings[op.buildingId].stage],first=stage&&Object.entries(stage.materials)[0];if(first){item=first[0];copy='需要：'+(LIFE_ITEMS.find(d=>d.id===item)?.name||item)+' ×'+first[1]+'\n背包已有 '+(life.inventory[item]||0)+' 份';}}
        else if(op?.type==='buy'){item=op.itemId;copy='需要：'+(LIFE_ITEMS.find(d=>d.id===item)?.name||item)+' ×'+op.quantity+'\n当前已有 '+(life.inventory[item]||0)+' 份';}
        else if(op?.type==='care')item=op.itemId||(op.kind==='treat'?'medicine':LIFE_ANIMALS.find(a=>a.id===op.animalId)?.foodItem||'bedding');
        b.replace(materials,'Need',copy,R(376,1249,373,130),R(360,1225,9,166),42,INK,0);
        if(item!=='bedding'){b.cut(materials,'MaterialIconPaper',R(66,1232,260,160),R(327,1225,9,166));const at=b.at(materials,R(66,1232,260,160));if(item)lifeArt(materials,'item',item,at.x,at.y,180);else v4Icon(materials,'book',at.x,at.y,125);}
        if(o)b.button(content,'life:primary',q.primary,q.primary,()=>act('life:primary'),f.primary?.label||'继续园长生活','前往临时床位');
        else b.button(content,'ReadGardenEnding',q.primary,q.primary,()=>{view.journalTab='chapters';view.journalJump=true;open('journal');},getLifeEpilogue(life).unlocked?'读周伯留下的话':'翻看归园日记','前往临时床位');
        tap(b.cut(content,'ViewCurrentStory',q.story),()=>open(o?'dialogue':'journal'));return finish();
    }

    if(key==='dialogue'){
        const q=zhouDialogue?LIFE_R5_REFERENCE_PIXELS.dialogue:LIFE_CORE_REFERENCE_PIXELS.dialogue,npc=o?.step.npc||'周伯',doctor=npc==='林医生';
        b.bits(p,'OriginalBackdrop',R(0,0,q.width,q.height),[q.back,q.skip,q.sheet,q.scene]);
        if(doctor||zhouDialogue)b.cut(p,'CurrentSpeakerScene',q.scene);
        else{const n=b.node(p,'CurrentSpeakerScene',q.scene);n.addComponent(Mask);lifeScenery(n,'home-scenery',0,0,q.scene.width,q.scene.height,.5,.27);lifeArt(n,'npc',npc,40,-10,730);}
        tap(b.round(p,'CloseLifePanel',q.back),()=>open('none'));tap(b.round(p,'DialogueSkip',q.skip),()=>open('none'));
        const sheet=b.node(p,'Dialogue',q.sheet);sheet.addComponent(BlockInputEvents);b.bits(sheet,'DialoguePaper',q.sheet,[q.speaker,q.copy,q.primary,q.secondary],{polygon:roundedReferencePolygon(q.sheet,64)});
        b.round(sheet,'Speaker',q.speaker);if(!doctor&&!zhouDialogue)b.replace(sheet,'SpeakerName',npc,R(295,1152,259,68),R(277,1161,14,60),55,'#FFF9DF');
        const copyPaper=zhouDialogue?R(62,1278,704,12):R(62,1249,704,12);
        b.cut(sheet,'DialogueCopyPaper',q.copy,copyPaper);const speech=o?.step.dialogue||'你留下的故事都在归园日记里。';note(sheet,'Dialogue',speech,q.copy,speech.length>44?36:43);
        if(!o){b.button(sheet,'ReadGardenEnding',q.primary,q.primary,()=>{view.journalTab='chapters';open('journal');},'翻看归园日记','我去准备床位');b.button(sheet,'ThinkLater',q.secondary,q.secondary,()=>open('none'),'回到园区','再问问护理方法',true,false);return finish();}
        const inspection=o.step.id==='life-03-diagnose'&&life.v61?.tutorial.mode==='new'&&life.v61.tutorial.inspected.length<3,bridge=o.step.operation.type==='build'&&o.step.operation.buildingId==='bridge'&&life.buildings.bridge.stage===0;
        if(inspection||bridge||(o.step.choices?.length||0)>0){
            const actionsTop=q.primary.y-17;b.cut(sheet,'DialogueActionsPaper',R(40,actionsTop,752,q.secondary.y+q.secondary.height-actionsTop+16),copyPaper);
            const entries: {id:string;label:string;enabled?:boolean}[]=inspection?['cold','dry','quiet'].map((cue,i)=>({id:'life:inspect:'+cue,label:(life.v61!.tutorial.inspected.includes(cue as any)?'✓ ':'')+['观察发抖','看看床垫','听听周围'][i],enabled:!life.v61!.tutorial.inspected.includes(cue as any)})):bridge?[{id:'life:bridge-plan:ramp',label:(life.v61?.bridgeType==='ramp'?'✓ ':'')+'缓坡桥 · 方便推车'},{id:'life:bridge-plan:straight',label:(life.v61?.bridgeType==='straight'?'✓ ':'')+'直桥 · 留出水岸'},{id:'life:step:'+o.step.id,label:'按选定方案施工'}]:(o.step.choices||[]).map(c=>({id:'life:step:'+o.step.id+':'+c.id,label:c.label}));
            const count=entries.length,h=Math.min(86,(270-(count-1)*12)/count);entries.forEach((a,i)=>{const green=count===2?i===0:i===count-1,dest=count===2?(i===0?q.primary:q.secondary):R(72,q.primary.y-10+i*(h+12),686,h);b.button(sheet,a.id,dest,green?q.primary:q.secondary,()=>act(a.id),a.label,'',a.enabled!==false,green);});
        }else{const id=o.step.id==='life-06-ward'?'life:select-bedding':'life:step:'+o.step.id,label=o.step.id==='life-06-ward'?'我去准备床位':o.step.verb;b.button(sheet,id,q.primary,q.primary,()=>act(id),label,zhouDialogue?'接过钥匙':'我去准备床位');
            b.button(sheet,'DialogueCareHelp',q.secondary,q.secondary,()=>doctor?act('life:animal:rabbit'):open('life'),doctor?'再问问护理方法':'看看这件事的目标','再问问护理方法',true,false);}
        return finish();
    }

    if(key==='care'){
        const q=LIFE_CORE_REFERENCE_PIXELS.care,chosen=LIFE_ANIMALS.find(d=>d.id===(view.animal||state.selectedAnimal))||LIFE_ANIMALS[0];
        b.bits(p,'OriginalBackdrop',R(0,0,q.width,q.height),[q.back,q.heading,q.tabRail,...q.cards,q.note,q.primary,q.nav]);tap(b.round(p,'CloseLifePanel',q.back),()=>open('none'));b.cut(p,'PageHeading',q.heading);b.nav(q.nav,open);
        b.round(p,'PartnerTabRail',q.tabRail);['animals','team','relations'].forEach((id,i)=>{const initial=view.partners==='animals',source=initial?q.tabs[i]:view.partners===id?q.tabs[0]:q.tabs[i===0?1:i];b.button(p,'PartnerTabs-'+id,q.tabs[i],source,()=>{view.partners=id as typeof view.partners;redraw();},['动物住客','救援搭档','人物关系'][i],initial?['动物住客','救援搭档','人物关系'][i]:view.partners===id?'动物住客':['救援搭档','救援搭档','人物关系'][i],true,view.partners===id,true);});
        const sc=b.scroll('PageScroll',R(14,405,826,1245),view.partners==='animals'?1245:1700),content=sc.content;
        if(view.partners!=='animals'){
            const paper=R(14,405,826,1245);b.cutFrom(content,'PartnerListPaper','reference-r5-diary-empty',paper,lifeBlankPaperSource(paper));const visits=view.partners==='team'?state.visits.filter(n=>['lin','liang','lan'].includes(n.id)):state.visits;
            const original=STORY_REFERENCE_PIXELS.npcs,scale=826/original.width,sourceOrder=['zhou','lin','liang','tang','lan','he'],
                fieldRects=[R(306,382,123,37),R(718,381,140,38),R(296,644,132,39),R(719,645,141,39),R(296,913,124,35),R(730,913,130,39)],
                blankRects=[R(302,382,3,37),R(715,381,3,38),R(291,644,3,39),R(730,645,3,39),R(292,913,3,39),R(733,913,3,39)];
            const holder=b.node(content,'ReferencePartnerCards',R(14,405,826,850));
            visits.forEach((person,i)=>{
                const index=sourceOrder.indexOf(person.id),source=original.cards[index],slot=original.cards[i];if(!source||!slot)return;
                const rr=R(14+slot.x*scale,405+(slot.y-220)*scale,source.width*scale,source.height*scale),n=b.node(holder,'Partner-'+person.id,rr);
                const map=(r:ReferenceRect)=>R(rr.x+(r.x-source.x)*scale,rr.y+(r.y-source.y)*scale,r.width*scale,r.height*scale);
                b.cutFrom(n,'NPCOriginalCard','reference-26',rr,source,{radius:52});
                if(person.id==='zhou'&&(view.npc||state.selectedNpc)!=='zhou'){
                    const neutral=original.cards[1];subtract(source,[R(source.x+22,source.y+19,source.width-44,source.height-40)]).forEach((edge,j)=>b.cutFrom(n,'NeutralNPCRim-'+j,'reference-26',map(edge),R(neutral.x+(edge.x-source.x)*neutral.width/source.width,neutral.y+(edge.y-source.y)*neutral.height/source.height,edge.width*neutral.width/source.width,edge.height*neutral.height/source.height),{polygon:roundedReferencePolygon(neutral,52)}));
                }
                const where=resolveLifeTarget(life,person.targetId)?.label||person.role,field=map(fieldRects[index]);b.cutFrom(n,'ActualNPCPlacePaper','reference-26',field,blankRects[index]);b.text(n,'NPCPlace',where,field,25,INK,true,0);
                tap(n,()=>{view.npc=person.id;open('npcs');});
            });
            b.round(content,'PartnerInvitation',q.note,q.note,66);b.replace(content,'PartnerInvitationText','园里的朋友，都有自己的故事',R(91,1390,674,77),R(82,1471,686,14),42);
            b.button(content,'PartnerSchedules',q.primary,q.primary,()=>open('npcs'),'查看朋友的行程','查看米粒');
            content.getComponent(UITransform)!.setContentSize(826,1245);referencePageGate(holder,'reference-26',{local:true});referencePageGate(content,'reference-r5-diary-empty',{local:true});return finish();
        }
        const health:Record<string,string>={unknown:'等待检查',sick:'需要照护',recovering:'康复观察',healthy:'健康'};
        LIFE_ANIMALS.forEach((d,i)=>{const r=q.cards[i],a=life.animals[d.id],selected=chosen.id===d.id,n=b.node(content,'Animal-'+d.id,r);b.round(n,'AnimalOriginal',r,r,60);
            const badge=[R(503,537,241,65),R(502,843,217,62),R(503,1153,213,62)][i],value=a.rescued?health[a.health]:'尚未相遇';if(value!=='健康')b.replace(n,'Health',value,R(badge.x+35,badge.y+9,badge.width-70,badge.height-18),R(badge.x+33,badge.y+9,9,badge.height-18),39,'#FFF9DF');
            const label=a.rescued?(resolveLifeTarget(life,a.locationId)?.label||'园区里'):'故事中的下一位朋友',field=[R(548,618,252,69),R(548,920,252,72),R(548,1230,252,72)][i];b.replace(n,'Residence',label,field,R(781,field.y,14,field.height),32,INK,0);
            if(selected||i===0){const marker=b.node(n,selected?'SelectionBorder':'UnselectedBorder',r);if(selected!== (i===0)){const g=marker.addComponent(Graphics);g.strokeColor=v4Color(selected?'#245F11':'#FFF1CE');g.lineWidth=selected?8:11;g.roundRect(-r.width/2+8,-r.height/2+8,r.width-16,r.height-16,60);g.stroke();}}
            tap(n,()=>{view.animal=d.id;actions.tap?.();redraw();});
        });
        b.round(content,'AnimalInvitation',q.note,q.note,66);const ready=LIFE_ANIMALS.some(d=>life.animals[d.id].rescued);if(!ready)b.replace(content,'Invitation','继续故事，与伙伴相遇',R(93,1390,672,77),R(82,1471,686,14),45);
        const id=life.animals[chosen.id].rescued?'life:animal:'+chosen.id:'life:primary';b.button(content,id,q.primary,q.primary,()=>act(id),life.animals[chosen.id].rescued?'查看'+chosen.name:'继续相遇的故事','查看米粒');return finish();
    }

    if(key==='animal'){
        const q=LIFE_CORE_REFERENCE_PIXELS.animal,d=LIFE_ANIMALS.find(a=>a.id===state.selectedAnimal)||LIFE_ANIMALS[0],a=life.animals[d.id],rabbit=d.id==='rabbit',health:Record<string,string>={unknown:'等待检查',sick:'需要照护',recovering:'康复观察',healthy:'健康'},hero=R(0,225,899,568);
        b.bits(p,'OriginalBackdrop',R(0,0,q.width,q.height),[q.back,q.heading,q.health,q.doctor,q.body,q.nav,...(!rabbit?[hero]:[])]);
        if(!rabbit){const n=b.node(p,'ResidentScene',hero);n.addComponent(Mask);lifeScenery(n,'settings-scenery',0,0,hero.width,hero.height,.5,.25);lifeArt(n,'building',d.buildingId,0,0,hero.height);}
        tap(b.round(p,'CloseLifePanel',q.back),()=>open('care'));b.cut(p,'PageHeading',q.heading);if(!rabbit)b.replace(p,'AnimalRecordTitle',d.name+'的照护记录',R(197,129,445,66),R(184,119,450,8),49);
        b.round(p,'CareHealth',q.health);const status=a.rescued?health[a.health]:'等待相遇';if(status!=='康复观察')b.replace(p,'CareHealthLabel',status,R(610,245,208,53),R(606,247,8,50),49,'#673806');b.round(p,'CareDoctor',q.doctor);if(!rabbit)b.replace(p,'CareDoctorLabel','园长照护',R(139,708,121,40),R(128,712,8,32),29);b.nav(q.nav,open);
        const sc=b.scroll('PageScroll',q.body,1220),content=sc.content,n=b.node(content,'CareChecklist',q.body),checks=[R(91,837,613,79),R(91,949,613,79),R(91,1061,613,79)],circles=[R(725,842,82,76),R(725,953,82,76),R(725,1063,82,76)];
        b.bits(n,'CarePaper',q.body,[...checks,...circles,q.records,q.primary,q.used],{polygon:roundedReferencePolygon(q.body,62)});
        const facts:readonly(readonly[string,boolean])[]=rabbit?[[life.buildings.ward.complete?'床位干燥':'床位待准备',life.buildings.ward.complete],[a.treatmentStage>=1?'护理已完成':'还没有使用护理包',a.treatmentStage>=1],[a.treatmentStage>=3?'复查已完成':'还需要一次复查',a.treatmentStage>=3]]:[['饱食 '+a.hunger+'/100',a.hunger>=60],['舒适 '+a.comfort+'/100',a.comfort>=60],['信任 '+a.trust+'/100',a.trust>=60]];
        facts.forEach(([value,done],i)=>{b.cut(n,'CareStepOriginal-'+i,checks[i]);if(value!==['床位干燥','护理已完成','还需要一次复查'][i])b.replace(n,'CareStep-'+i,value,checks[i],R(55,832,25,89),51,INK,0);const mark=b.node(n,'CareDone-'+i,circles[i]),source=done?circles[0]:circles[2];
            b.destinationPaper(mark,'CareCheckPaper-'+i,circles[i],source);
            b.round(mark,done?'Tick':'OpenCircle',circles[i],source);});
        tap(b.round(n,'CareRecords',q.records),()=>{view.careRecord=!view.careRecord;redraw();});
        const id=!a.rescued?'life:primary':rabbit&&a.health==='sick'?'life:care:rabbit:treat':rabbit&&a.health==='recovering'?(a.treatmentStage<2?'life:care:rabbit:observe':'life:care:rabbit:recheck'):'life:care:'+d.id+':feed';
        const label=!a.rescued?'继续相遇的故事':rabbit&&a.health==='sick'?'按处方完成护理':rabbit&&a.health==='recovering'?(a.treatmentStage<2?'观察并记录':'请林医生复查'):'给'+d.name+'准备一餐';b.button(n,id,q.primary,q.primary,()=>act(id),label,'请林医生复查');tap(b.cut(n,'CareUsedItems',q.used),()=>{view.careRecord=true;redraw();});
        const rr=R(35,1550,827,380),at=b.at(content,rr),routine=v4Plate(content,'DailyAnimalCare',at.x,at.y,rr.width,rr.height,'paper',42);v4Text(routine,'Title','日常相处',0,130,740,70,44,INK,true,1);native(content,'life:care:'+d.id+':clean','清理住处',R(65,1660,355,83),()=>act('life:care:'+d.id+':clean'),a.rescued&&a.health==='healthy',false);native(content,'life:care:'+d.id+':play','安抚陪伴',R(475,1660,355,83),()=>act('life:care:'+d.id+':play'),a.rescued&&a.health==='healthy',false);native(content,rabbit?'life:basic-feed:rabbit':'life:guide:'+a.locationId,rabbit?'免费基础干草':'去看'+d.name,R(65,1773,765,84),()=>act(rabbit?'life:basic-feed:rabbit':'life:guide:'+a.locationId),a.rescued,false);
        if(view.careRecord){const overlay=b.node(p,'CareRecordOverlay',R(0,0,q.width,q.height));overlay.addComponent(BlockInputEvents);const dim=overlay.addComponent(Graphics);dim.fillColor=v4Color('#143516',180);dim.rect(-q.width/2,-q.height/2,q.width,q.height);dim.fill();const modal=v4Plate(overlay,'CareRecordDetails',0,0,810,610,'paper',48);v4Text(modal,'RecordHeading',d.name+'的照护记录',0,225,745,80,51,INK,true,1);v4Text(modal,'RecordLines','护理包使用 '+a.careCounts.treat+' 次\n观察 '+a.careCounts.observe+' 次 · 复查 '+a.careCounts.recheck+' 次\n喂食 '+a.careCounts.feed+' 次\n'+(rabbit?'病例阶段：'+health[a.health]:d.environment),0,20,735,290,39,INK,false,0);v4Button(modal,'CloseCareRecords','收起记录',0,-224,710,93,()=>{view.careRecord=false;redraw();},{surface:'green',size:42});}
        return finish();
    }

    if(key==='inventory'){
        const q=LIFE_CORE_REFERENCE_PIXELS.inventory,food=foodItems,items=inventoryItems,selected=items.find(i=>i.id===state.selectedItem)||items[0];
        b.bits(p,'OriginalBackdrop',R(0,0,q.width,q.height),[q.back,q.heading,q.tabs,...(emptyInventory?[LIFE_R5_REFERENCE_PIXELS.inventory.body]:[q.grid,q.detail]),q.nav]);tap(b.round(p,'CloseLifePanel',q.back),()=>open('none'));b.cut(p,'PageHeading',q.heading);b.nav(q.nav,open);
        const labels=['全部','食物','材料','纪念物'],tabIds=['all','food','material','memory'],tabRects=[R(24,491,214,77),R(238,491,186,77),R(424,491,203,77),R(627,491,203,77)];b.bits(p,'InventoryTabRail',q.tabs,tabRects,{polygon:roundedReferencePolygon(q.tabs,q.tabs.height/2)});tabIds.forEach((id,i)=>{const initial=view.inventory==='all',source=initial?tabRects[i]:view.inventory===id?tabRects[0]:tabRects[i===0?1:i];
            b.destinationPaper(p,'InventoryTabPaper-'+id,tabRects[i],source);
            b.button(p,'InventoryTabs-'+id,tabRects[i],source,()=>{view.inventory=id as typeof view.inventory;redraw();},labels[i],initial?labels[i]:view.inventory===id?'全部':labels[i===0?1:i],true,view.inventory===id);});
        if(!selected){
            const e=LIFE_R5_REFERENCE_PIXELS.inventory,n=b.node(p,'InventoryEmpty',e.body),memory=view.inventory==='memory';
            b.bits(n,'EmptyPaper',e.body,[e.illustration,e.title,e.reason,e.primary],{polygon:roundedReferencePolygon(e.body,64)});b.cut(n,'EmptyIllustration',e.illustration);
            b.cut(n,'EmptyTitleOriginal',e.title);b.cut(n,'EmptyReasonOriginal',e.reason);
            if(memory){b.replace(n,'EmptyTitle','纪念从亲手做过的事开始',e.title,R(116,1104,620,15),43);b.replace(n,'EmptyReason','旧铃铛与故事选择留在场景里，归园日记记下已完成的纪念。',e.reason,R(113,1314,626,12),32,MUTED);}
            b.button(n,memory?'panel:journal':'panel:shop',e.primary,e.primary,()=>act(memory?'panel:journal':'panel:shop'),memory?'翻看归园日记':'去小镇采购','去小镇采购');return finish();
        }
        const gridHeight=Math.max(525,Math.ceil(items.length/3)*253+20),grid=b.scroll('PageScroll',q.grid,gridHeight),content=grid.content;
        // The original grid only contains two rows. Additional owned items
        // retain its paper when scrolled, instead of opening a dark hole.
        b.cut(content,'InventoryScrollPaper',R(q.grid.x,q.grid.y,q.grid.width,gridHeight),R(18,1121,816,11));
        const blankSlot=R(40,870,251,224),firstSlot=R(40,617,253,241),rawSlots=[firstSlot,R(300,619,252,241),R(560,620,253,239)],slots=[...rawSlots,R(39,869,253,226),R(300,869,252,226),R(560,869,253,226)];b.bits(content,'InventoryGridPaper',q.grid,slots,{polygon:roundedReferencePolygon(q.grid,48)});
        for(let i=0;i<Math.max(6,items.length);i++){const item=items[i],r=slots[i]||R(40+i%3*260,1135+Math.floor((i-6)/3)*253,253,241),n=b.node(content,'Slot-'+i,r),isSelected=item?.id===selected?.id;b.cut(n,'SlotFrame',r,isSelected?firstSlot:blankSlot,31,{radius:31});b.cut(n,'SlotBlank',R(r.x+18,r.y+18,r.width-36,r.height-36),R(73,898,183,163));
            if(!item)continue;const index=['medicine','bedding','timber'].indexOf(item.id),art=R(r.x+19,r.y+15,216,165);if(index>=0)b.cut(n,'ItemArt',art,R(rawSlots[index].x+19,rawSlots[index].y+15,216,165));else{const at=b.at(n,art);lifeArt(n,'item',item.id,at.x,at.y,170);}
            const qty=R(r.x+71,r.y+r.height-67,111,52),amount=life.inventory[item.id],qn=b.node(n,'QuantityPill',qty);b.round(qn,'OriginalQuantity',qty,R(111,794,114,50),25);if(amount!==1)b.replace(qn,'Quantity','×'+amount,R(qty.x+17,qty.y+5,qty.width-34,qty.height-12),R(131,799,7,35),37);if(isSelected)b.node(n,'SelectionBorder',r);tap(n,()=>act('life:item:'+item.id));}
        const n=b.node(p,'SelectedItem',q.detail),fields=[R(43,1153,250,176),R(305,1167,490,60),R(308,1239,363,66),R(126,1339,126,111),R(315,1349,475,83),q.primary,R(257,1585,344,65)];b.bits(n,'InventoryDetailPaper',q.detail,fields,{polygon:roundedReferencePolygon(q.detail,50)});fields.filter(r=>r!==q.primary).forEach((r,i)=>b.cut(n,'DetailField-'+i,r));
        const medicine=selected.id==='medicine',qty=life.inventory[selected.id];if(!medicine){b.cut(n,'SelectedItemArtPaper',fields[0],R(285,1158,13,161));const at=b.at(n,fields[0]);lifeArt(n,'item',selected.id,at.x,at.y,220);b.cut(n,'UseTargetArtPaper',fields[3],R(286,1341,13,111));lifeArt(n,'item',selected.id,b.at(n,fields[3]).x,b.at(n,fields[3]).y,110);}
        if(!medicine||qty!==1)b.replace(n,'Name',selected.name+' ×'+qty,fields[1],R(796,1167,12,60),43,INK,0);
        if(!medicine)b.replace(n,'UseType',food.has(selected.id)?'食物与补给':'建设与照护材料',R(329,1250,320,45),R(316,1252,8,40),36);
        const target=resolveLifeTarget(life,lifeItemUseTarget(life,selected.id))?.label||'园区';b.replace(n,'Place','使用地点：'+target+'\n靠近现场后使用',fields[4],R(797,1349,11,83),37,INK,0);
        b.button(n,'life:use-item:'+selected.id,q.primary,q.primary,()=>act('life:use-item:'+selected.id),medicine?'前往床位使用':'前往现场使用','前往床位使用');
        const prescription=!selected.requiresPrescription||life.prescriptions.includes(selected.requiresPrescription);if(!selected.requiresPrescription||!prescription)b.replace(n,'Prescription',selected.requiresPrescription?'请先请林医生检查':'按实际使用消耗',R(277,1595,305,46),R(266,1599,9,36),32);return finish();
    }

    if(key==='homestead'){
        const q=LIFE_CORE_REFERENCE_PIXELS.homestead,current=o?.step.operation.type==='build'?o.step.operation.buildingId:LIFE_BUILDINGS.find(d=>life.flags.includes(d.unlockFlag)&&!life.buildings[d.id].complete)?.id||'warmhouse',order=[current,...['warmhouse','treehouse','pool'].filter(id=>id!==current),...LIFE_BUILDINGS.map(d=>d.id).filter(id=>id!==current&&!['warmhouse','treehouse','pool'].includes(id))],defs=[...LIFE_BUILDINGS].sort((a,c)=>order.indexOf(a.id)-order.indexOf(c.id));
        b.bits(p,'OriginalBackdrop',R(0,0,q.width,q.height),[q.back,q.heading,q.summary,q.body,q.nav]);tap(b.round(p,'CloseLifePanel',q.back),()=>open('none'));b.cut(p,'PageHeading',q.heading);b.nav(q.nav,open);
        const summary=b.node(p,'ConstructionSummary',q.summary);b.round(summary,'OriginalSummary',q.summary);b.replace(summary,'ConstructionCount','已建成 '+LIFE_BUILDINGS.filter(d=>life.buildings[d.id].complete).length+'/'+LIFE_BUILDINGS.length,R(61,306,280,51),R(49,298,12,64),41);if(f.coins!==180)b.replace(summary,'Coins',String(f.coins),R(489,306,86,49),R(578,302,12,60),45);if(f.parts!==30)b.replace(summary,'Parts',String(f.parts),R(726,306,72,49),R(798,304,9,57),45);
        const sc=b.scroll('PageScroll',q.body,790+(defs.length-1)*235),content=sc.content;b.bits(content,'BuildListGaps',q.body,[q.main,q.secondary,q.tertiary]);
        defs.forEach((d,i)=>{const building=life.buildings[d.id],stage=d.stages[building.stage],unlocked=life.flags.includes(d.unlockFlag),materials=stage?[...Object.entries(stage.materials),...(stage.parts?[['parts',stage.parts] as [string,number]]:[])]:[],r=i===0?q.main:i===1?q.secondary:i===2?q.tertiary:R(14,1660+(i-3)*235,825,214),n=b.node(content,'Build-'+d.id,r);
            if(i===0){const icon=R(29,416,446,357),title=R(490,457,317,73),phase=R(507,547,271,77),desc=R(538,653,268,73),row0=R(43,782,766,93),row1=R(43,882,766,93),cost=R(226,1105,402,62);b.bits(n,'BuildMainPaper',q.main,[icon,title,phase,desc,row0,row1,q.primary,cost],{polygon:roundedReferencePolygon(q.main,50)});b.cut(n,'BuildingIcon',icon);if(d.id!=='warmhouse'){b.cut(n,'BuildingIconPaper',icon,R(483,425,9,340));const at=b.at(n,icon);lifeArt(n,'building',d.id,at.x,at.y,350);}
                b.cut(n,'BuildingTitle',title);if(d.name!=='暖芽照护棚')b.replace(n,'Title',d.name,title,R(795,453,12,80),47,INK,0);b.round(n,'Phase',phase);const phaseLabel=building.complete?'已经建成':'阶段 '+(building.stage+1)+'/'+d.stages.length;if(phaseLabel!=='阶段 1/2')b.replace(n,'PhaseLabel',phaseLabel,R(535,563,214,48),R(515,560,15,48),42,'#673806');b.replace(n,'Description',stage?.label||'已经留在园子里',desc,R(808,640,8,88),34,INK,0);
                const rows=materials.length?materials:[['',0] as [string,number]],count=Math.max(2,rows.length),rowHeight=count===2?93:Math.min(93,190/count-6);if(count>2)b.cut(n,'ExtraMaterialRowsPaper',R(43,782,766,193),R(30,980,790,9));rows.forEach(([id,needed],j)=>{const rr=R(43,782+j*(count===2?100:rowHeight+6),766,rowHeight),source=j===0?row0:row1,row=b.node(n,'MaterialRow-'+id,rr);b.cut(row,'OriginalMaterialRow',rr,source,30,{radius:30});const owns=id==='parts'?f.parts:life.inventory[id]||0;
                    if(id&&!(j===0&&id==='timber')){const area=R(rr.x+34,rr.y,153,rr.height),paper=b.node(row,'MaterialArtPaper',area);b.paper(paper,'MaterialPaperTexture',area,R(225,source.y,5,source.height),12);const art=R(rr.x+50,rr.y+8,100,rr.height-16),at=b.at(row,art);if(id==='parts'){const ih=Math.min(68,rr.height-14),iw=ih*77/62;b.cut(row,'PartsIcon',R(rr.x+100-iw/2,rr.y+(rr.height-ih)/2,iw,ih),R(633,295,77,62));}else lifeArt(row,'item',id,at.x,at.y,Math.min(100,rr.height));}
                    const name=id==='parts'?'零件':LIFE_ITEMS.find(it=>it.id===id)?.name||'设施已完成';b.replace(row,'Material-'+id,name,R(231,rr.y+10,310,rr.height-20),R(528,source.y+14,12,source.height-28),39,INK,0);b.replace(row,'MaterialAmount-'+id,id?owns+' / '+needed:'',R(561,rr.y+10,112,rr.height-20),R(669,source.y+15,13,source.height-30),39,owns>=needed?INK:'#986333');
                    const size=Math.min(68,rr.height-14),mark=R(700,rr.y+(rr.height-size)/2,70*size/68,size),a=b.at(row,mark);b.cut(row,'MaterialCheckPaper',R(688,rr.y+5,90,rr.height-10),R(677,source.y+10,10,source.height-20));if(id&&owns>=needed){const m=b.node(row,'MaterialReady-'+id,mark);b.cut(m,'Tick',mark,R(700,source.y+14,70,68));}else lifeCheck(row,'MaterialReady-'+id,a.x,a.y,false,size);
                });
                if(materials.length<2)b.cut(n,'UnusedMaterialPaper',row1,R(30,980,790,9));const action=building.complete?'life:guide:'+d.targetId:current===d.id&&o?.step.operation.type==='build'?'life:primary':'life:build:'+d.id;b.button(n,action,q.primary,q.primary,()=>act(action),building.complete?'去看看':unlocked?'前往施工':'继续故事后解锁','前往施工',building.complete||unlocked);
                b.cut(n,'BuildCost',cost);if(!stage||stage.coins!==6)b.replace(n,'BuildCostLabel',stage?'本次施工 '+stage.coins+' 金币':'设施已完成',R(261,1114,330,44),R(239,1119,17,35),37);
            }else{const src=d.id==='pool'?q.tertiary:q.secondary;b.cut(n,'OtherBuildingOriginal',r,src,30,{radius:50});const name=R(491,r.y+24,300,88),badge=R(458,r.y+105,306,81);if(!['treehouse','pool'].includes(d.id)){b.cut(n,'OtherBuildingArtPaper',R(32,r.y+14,413,184),R(819,1225,8,150));const at=b.at(n,R(32,r.y+14,413,184));lifeArt(n,'building',d.id,at.x,at.y,195);}b.replace(n,'Title',d.name,name,R(805,src.y+20,13,165),42,INK,0);
                const id=building.complete?'life:guide:'+d.targetId:'life:build:'+d.id,label=building.complete?'已建成 · 去看看':unlocked?'前往工程':'等待解锁';b.button(n,id,badge,R(458,1303,306,81),()=>act(id),label,'等待解锁',building.complete||unlocked,false);
            }
        });return finish();
    }
    return false;
}

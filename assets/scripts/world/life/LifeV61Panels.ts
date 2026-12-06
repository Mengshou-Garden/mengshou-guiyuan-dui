import { BlockInputEvents, Button, Color, Graphics, Mask, Node, Rect, ScrollView, Size, Sprite, SpriteFrame, UITransform, Vec2 } from 'cc';
import type { WorldV4HUDFrame, WorldV4HUDActions, WorldV4UILayout, WorldV4Panel, WorldV4Card } from '../v4/WorldV4HUD';
import { v4Button, v4Color, v4Icon, v4Node, v4Plate, v4Portrait, v4Progress, v4Text } from '../v4/WorldV4UIArt';
import { BUILDING_ICON_INDEX, ITEM_ICON_INDEX, NPC_PORTRAIT_INDEX, uiV61Art } from '../../ui/UIV61Assets';
import { getLifeObjective } from './LifeCore';
import { LIFE_ANIMALS, LIFE_BUILDINGS, LIFE_CHAPTERS, LIFE_ITEMS, LIFE_SIDE_QUESTS } from './LifeContent';
import { lifeItemUseTarget, LIFE_ACTIVITY_LABELS } from './LifeSession';
import { resolveLifeTarget } from './LifeServicePoints';
import { drawLifeV61MapPanel } from './LifeV61MapPanel';
import {lifeArt,lifeCheck,lifeOutline,lifePanelView,lifePill,lifePortraitWindow,lifeRoundedMask,lifeRule,lifeScenery,lifeTabs,lifeTap} from './LifeV61Layout';
import {getLifeChronicle,getLifeEpilogue} from './LifeNarrative';
import {viewportFor} from '../../ui/Responsive';
import {buildLifeReferencePanel} from './LifeReferencePanels';
import {buildLifeReferenceCorePanel} from './LifeReferenceCorePanels';
import {buildLifeReferenceStoryPanel} from './LifeReferenceStoryPanels';

const supported=new Set<WorldV4Panel>(['life','care','shop','homestead','business','journal','farm','inventory','dialogue','npcs','animal','placement','harvest']);
const titles:Partial<Record<WorldV4Panel,string>>={life:'园务',care:'伙伴',shop:'唐掌柜的药房',homestead:'建造',business:'今日开园',journal:'归园日记',farm:'晨露农场',inventory:'背包',dialogue:'',npcs:'园区伙伴',animal:'照护记录',placement:'暖芽照护棚',harvest:'第一畦鲜菜的去处',map:'归园地图'};
const health:Record<string,string>={unknown:'等待检查',sick:'需要照护',recovering:'康复观察',healthy:'健康'};
const ink='#214E25',muted='#72623E';

/** Native page families matching the approved 06–16/25–26/34 boards.
 * Text, inventory counts and every action remain authoritative game state. */
export function buildLifeV61Panel(parent:Node,f:WorldV4HUDFrame,l:WorldV4UILayout,actions:WorldV4HUDActions):boolean{
    if(!f.lifeView||(!supported.has(f.panel)&&!(f.panel==='map'&&f.activity==='life')))return false;
    if(buildLifeReferencePanel(parent,f,actions))return true;
    if(buildLifeReferenceCorePanel(parent,f,actions))return true;
    if(buildLifeReferenceStoryPanel(parent,f,actions))return true;
    const state=f.lifeView,life=state.life,o=getLifeObjective(life),w=l.width,x=l.center;
    const view=lifePanelView(parent.parent||parent);
    const worldPanel=f.panel==='placement'||f.panel==='harvest';
    const page=v4Node(parent,'V61Page-'+f.panel,0,0,360,640);
    const sceneryLayer=worldPanel?undefined:v4Node(page,'PageSceneryLayer',0,0,360,640);
    if(sceneryLayer){const bounds=viewportFor(page),cx=(bounds.left+bounds.right)/2,cy=(bounds.top+bounds.bottom)/2;lifeScenery(sceneryLayer,'settings-scenery',cx,cy,bounds.width,bounds.height);const shield=v4Node(page,'PageShield',cx,cy,bounds.width,bounds.height);shield.addComponent(BlockInputEvents);}
    const redraw=()=>{page.removeFromParent();page.destroy();buildLifeV61Panel(parent,f,l,actions);};
    const act=(id:string)=>{actions.tap?.();actions.action(id);};
    const open=(panel:WorldV4Panel)=>{actions.tap?.();actions.panel(panel);};
    const button=(p:Node,id:string,label:string,cx:number,cy:number,bw:number,bh=44,enabled=true,primary=true)=>{
        const b=v4Button(p,id,label,cx,cy,bw,bh,()=>act(id),{enabled,surface:primary?'green':'paper',size:primary?Math.min(22,Math.max(15,bh*.42)):Math.min(17,Math.max(12,bh*.36))});b.node.addComponent(BlockInputEvents);return b.node;
    };
    const text=(p:Node,name:string,value:string,cx:number,cy:number,bw:number,bh=26,size=16,bold=false,color=ink,align:0|1|2=0)=>v4Text(p,name,value,cx,cy,bw,bh,size,color,bold,align);
    const art=lifeArt;
    const title=state.storyChoice?.title||(f.panel==='animal'?(LIFE_ANIMALS.find(a=>a.id===state.selectedAnimal)?.name||'伙伴')+'的照护记录':titles[f.panel]||'');
    if(f.panel!=='dialogue'||state.storyChoice){const shop=f.panel==='shop',floating=f.panel==='care'||f.panel==='homestead',headingW=shop?w*.74:Math.min(w-104,Math.max(150,title.length*24+72)),heading=v4Plate(page,'PageHeading',x+(shop?w*.075:0),l.top-30,headingW,50,floating?'quiet':f.panel==='journal'?'green':'paper',24),withIcon=f.panel==='life'||f.panel==='map';
        const titleIcons:Partial<Record<WorldV4Panel,string>>={life:'book',care:'paw',inventory:'box',homestead:'hammer',journal:'book',npcs:'paw',business:'camp',map:'map'};
        if(withIcon)v4Icon(heading,titleIcons[f.panel]||'leaf',-headingW/2+29,0,29);
        const headingText=text(heading,'Title',title,withIcon?18:0,0,headingW-(withIcon?61:20),45,shop?27:floating?37:title.length>6?20:26,true,f.panel==='journal'?'#FFF5DD':ink,1);if(floating){headingText.enableOutline=true;headingText.outlineColor=v4Color('#FFF6DA');headingText.outlineWidth=4;}
        if(f.panel==='journal'||f.panel==='npcs'||state.storyChoice)v4Icon(heading,'paw',0,23,25);
        if(!shop){v4Icon(heading,'leaf',-headingW/2-7,-11,23);v4Icon(heading,'leaf',headingW/2+7,-11,23);}}
    const back=v4Button(page,'CloseLifePanel','',x-w/2+23,l.top-30,44,44,()=>{
        if(f.panel==='placement')act('life:house-cancel');else open('none');
    },{surface:'quiet',icon:'back',iconOnly:true});back.node.addComponent(BlockInputEvents);const backArt=back.node.addComponent(Graphics);backArt.fillColor=v4Color('#BF8F3E',160);backArt.circle(0,-1,21);backArt.fill();backArt.fillColor=v4Color('#FFF2C9');backArt.strokeColor=v4Color('#FFFBE3');backArt.lineWidth=1.2;backArt.circle(0,0,20);backArt.fill();backArt.stroke();
    const dockH=worldPanel||['dialogue','journal','map'].includes(f.panel)?0:68;
    if(dockH){
        const dock=v4Plate(page,'LifeNavigation',x,l.bottom+30,w,60,'paper',24);dock.addComponent(BlockInputEvents);
        [['园务','book','life'],['伙伴','paw','care'],['建造','hammer','homestead'],['背包','box','inventory']].forEach(([label,icon,panel],i)=>{
            const cx=-w/2+(i+.5)*w/4,selected=panel===f.panel||(panel==='care'&&['animal','npcs'].includes(f.panel));
            const green=selected&&panel==='life',tab=v4Plate(dock,'Tab-'+panel,cx,0,w/4-8,52,selected?(green?'green':'gold'):'quiet',18);tab.addComponent(Button);tab.on(Button.EventType.CLICK,()=>open(panel as WorldV4Panel));
            v4Icon(tab,icon,0,10,32,green?'#FFF7DB':ink);text(tab,'Label',label,0,-17,w/4-12,22,16,true,green?'#FFF7DB':ink,1);
            if(i<3){const rule=v4Node(dock,'NavigationDivider-'+i,-w/2+(i+1)*w/4,0,1,31),g=rule.addComponent(Graphics);g.strokeColor=v4Color('#D4AF68',150);g.lineWidth=1;g.moveTo(0,-15);g.lineTo(0,15);g.stroke();}
        });
    }
    const contentTop=l.top-(f.panel==='dialogue'&&!state.storyChoice?8:65),contentBottom=l.bottom+dockH+8,contentH=contentTop-contentBottom;
    if(f.panel==='life')v4Plate(page,'LifePageBody',x,(contentTop+contentBottom)/2,w,contentH,'paper',23);
    function scroll(height:number):Node{
        const viewport=v4Node(page,'PageScroll',x,(contentTop+contentBottom)/2,w,contentH);
        viewport.addComponent(Mask);const sv=viewport.addComponent(ScrollView);sv.horizontal=false;sv.vertical=true;sv.inertia=true;sv.elastic=false;
        const content=v4Node(viewport,'ScrollableContent',0,contentH/2,w,height);
        content.getComponent(UITransform)!.setAnchorPoint(.5,1);sv.content=content;
        return content;
    }
    function card(p:Node,id:string,y:number,height:number):Node{return v4Plate(p,id,0,y,w-2,height,'paper',20);}
    function note(p:Node,value:string,y:number){text(p,'Note',value,0,y,w-40,38,13,false,muted,1);}
    function localButton(p:Node,id:string,label:string,cx:number,cy:number,bw:number,bh:number,run:()=>void,selected=false):Node {
        const b=v4Button(p,id,label,cx,cy,bw,bh,()=>{actions.tap?.();run();},{surface:selected?'green':'paper',size:14});b.node.addComponent(BlockInputEvents);return b.node;
    }
    function tabRow(p:Node,id:string,choices:readonly {id:string;label:string}[],selected:string,y:number,choose:(id:string)=>void):void {lifeTabs(p,id,choices,selected,y,w-4,id=>{actions.tap?.();choose(id);redraw();});}
    function animalScene(p:Node,id:string,cx:number,cy:number,size:number):void {const def=LIFE_ANIMALS.find(a=>a.id===id);if(!def)return;art(p,'building',def.buildingId,cx,cy,size);}
    function sideQuestCard(p:Node,q:typeof LIFE_SIDE_QUESTS[number],y:number):void {
        const saved=life.sideQuests[q.id],index=saved?.stepIndex||0,done=!!saved?.completed||index>=q.steps.length,unlocked=life.flags.includes(q.unlockFlag),step=q.steps[Math.min(index,q.steps.length-1)],n=card(p,'Story-'+q.id,y,218);
        art(n,'npc',step.npc,-w/2+47,67,86);text(n,'Title',q.title,36,76,w-120,44,20,true);lifePill(n,'StoryStatus',done?'已写下结尾':unlocked?'第 '+(index+1)+' / '+q.steps.length+' 步':'等待相遇',36,40,w-125,24,done);
        text(n,'StoryDialogue',done?step.outcome:unlocked?step.dialogue:q.description,0,-3,w-38,72,14);
        q.steps.forEach((s,i)=>lifeCheck(n,'StoryStep-'+i,-(q.steps.length-1)*15+i*30,-55,life.completedSteps.includes(s.id)||index>i||done,18));
        button(n,'life:side:'+q.id,done?'这段故事已完成':unlocked?step.verb:'继续主线后相遇',0,-83,w-36,42,unlocked&&!done);
    }
    function genericCard(p:Node,c:WorldV4Card,y:number,height=174):void{
        const n=card(p,c.id,y,height);let titleX=0,titleW=w-36;
        if(c.icon){v4Icon(n,c.icon,-w/2+33,height/2-31,28);titleX=15;titleW=w-72;}
        text(n,'Title',c.title,titleX,height/2-31,titleW,31,19,true);
        if(c.badge)text(n,'Badge',c.badge,w/2-57,height/2-57,85,22,12,true,muted,2);
        text(n,'Description',[c.subtitle,c.description,c.footnote].filter(Boolean).join('\n'),0,height/2-83,w-40,66,14);
        const aa=[...(c.action?[c.action]:[]),...(c.actions||[])].slice(0,4);
        aa.forEach((a,i)=>button(n,a.id,a.label,aa.length===1?0:(i%2===0?-1:1)*(w/4-5),-height/2+29+(Math.ceil(aa.length/2)-1-Math.floor(i/2))*46,aa.length===1?w-34:w/2-22,40,a.enabled!==false,a.tone!=='secondary'&&a.tone!=='quiet'));
    }
    if(f.panel==='placement'){
        const preview=v4Plate(page,'PlacementInstructions',x,contentTop-24,w,44,'paper',20);text(preview,'Copy','点选地基，调整入口朝向',0,0,w-28,32,17,true,ink,1);
        const base=l.bottom+18;
        const a=button(page,'life:house-preview:sheltered','背风安静',x-w/4,base+134,w/2-8,48,true,false),b=button(page,'life:house-preview:near-care','靠近照护台',x+w/4,base+134,w/2-8,48,true,false);
        const selected=state.previewChoice==='sheltered'?a:b;lifeOutline(selected,w/2-8,48);lifeCheck(selected,'ChosenOrientation',w/4-26,0,true,22);
        button(page,'life:house-cancel','取消',x-w/4,base+80,w/2-8,44,true,false);
        button(page,'life:house-rotate','旋转入口',x+w/4,base+80,w/2-8,44,true,false);
        button(page,'life:house-confirm','确认位置',x,base+23,w,52);
        return true;
    }
    if(f.panel==='dialogue'){
        if(state.storyChoice){
            const choice=state.storyChoice,rows=Math.ceil(choice.choices.length/2),heroH=contentH*.36,quoteH=contentH*.115,choiceH=contentH*.30,stride=choiceH+11,content=scroll(Math.max(contentH,heroH+quoteH+rows*stride+111));
            const scene=v4Node(content,'StoryChoiceScene',0,-heroH/2,w+4,heroH);scene.addComponent(Mask);
            if(choice.questId.includes('bell'))lifeScenery(scene,'bell-story-scenery',0,0,w+4,heroH,.5,.60);
            else{lifeScenery(scene,'settings-scenery',0,0,w+4,heroH,.5,.20);art(scene,'building','warmhouse',-58,0,heroH);art(scene,'npc',choice.speaker,64,-9,heroH);}
            const quote=card(content,'StoryChoiceQuotation',-heroH-quoteH/2+2,quoteH);text(quote,'StoryText',choice.dialogue,0,0,w-36,quoteH-12,19,true,ink,1);
            choice.choices.forEach((c,i)=>{const cw=w/2-7,n=v4Plate(content,'ChoicePreview-'+c.id,(i%2?1:-1)*w/4,-heroH-quoteH-8-choiceH/2-Math.floor(i/2)*stride,cw,choiceH,'paper',18),chosen=choice.selectedChoice===c.id,artH=choiceH*.55;
                const window=v4Node(n,'ChoiceArt',0,choiceH/2-artH/2-7,cw-14,artH);lifeRoundedMask(window,cw-14,artH,13);lifeScenery(window,'settings-scenery',0,0,cw-14,artH,.6,.15);
                if(c.id==='porch'||c.id==='cabinet')uiV61Art(window,'bell-choice-vignettes',0,0,cw-14,cw-14,c.id==='porch'?0:1,2,1);
                else{art(window,'npc',choice.speaker,-24,0,109);art(window,'item',c.id.includes('seed')?'seeds':c.id.includes('food')?'vegetables':'bell',34,-12,70);}
                text(n,'ChoiceTitle',c.label,0,-choiceH*.17,cw-20,32,19,true,ink,1);text(n,'Consequence',c.description||'',0,-choiceH*.36,cw-24,choiceH*.23,14,false,ink,1);
                if(chosen){lifeOutline(n,cw,choiceH);lifeCheck(n,'ChoiceSelected',cw/2-13,choiceH/2-8,true,26);}lifeTap(n,()=>act('life:side-preview:'+c.id));
            });
            const base=-heroH-quoteH-rows*stride-15;button(content,'life:side-confirm','确认选择',0,base-24,w-70,53,!!choice.selectedChoice);const cancel=v4Button(content,'life:side-cancel','先想一想',0,base-76,w-100,34,()=>act('life:side-cancel'),{surface:'quiet',size:17});cancel.node.addComponent(BlockInputEvents);lifeRule(cancel.node,0,-11,70);return true;
        }
        if(!o){open('journal');return true;}
        const npc=o.step.npc,inspection=o.step.id==='life-03-diagnose'&&life.v61?.tutorial.mode==='new'&&life.v61.tutorial.inspected.length<3,branch=o.step.operation.type==='build'&&o.step.operation.buildingId==='bridge'&&life.buildings.bridge.stage===0;
        const sheetH=inspection||branch?352:278+Math.max(0,(o.step.choices?.length||0)-2)*48,heroH=Math.max(254,contentH-sheetH+20),content=scroll(Math.max(contentH,heroH+sheetH+8));
        if(npc==='林医生')lifeScenery(content,'clinic-scenery',0,-heroH/2,w+6,heroH,.63,.62);
        else{lifeScenery(content,'home-scenery',0,-heroH/2,w+6,heroH,.5,.26);art(content,'building',o.step.operation.type==='build'?o.step.operation.buildingId:'warmhouse',-49,-heroH/2-17,heroH*.82);if(NPC_PORTRAIT_INDEX[npc]!==undefined)art(content,'npc',npc,55,-heroH*.57,heroH*.93);else v4Portrait(content,'rabbit',33,-heroH*.65,heroH*.53);}
        const h=sheetH,sheet=card(content,'Dialogue',-heroH-h/2+8,h);sheet.addComponent(BlockInputEvents);
        lifePill(sheet,'Speaker',npc,-w/2+75,h/2-7,127,35,true);text(sheet,'Dialogue',o.step.dialogue,0,h/2-81,w-40,105,18,false,ink,0);
        if(o.step.id==='life-03-diagnose'&&life.v61?.tutorial.mode==='new'&&life.v61.tutorial.inspected.length<3){
            ['cold','dry','quiet'].forEach((cue,i)=>button(sheet,'life:inspect:'+cue,(life.v61!.tutorial.inspected.includes(cue as any)?'✓ ':'')+['观察发抖','看看床垫','听听周围'][i],0,h/2-162-i*49,w-34,43,!life.v61!.tutorial.inspected.includes(cue as any),false));
        }else if(o.step.operation.type==='build'&&o.step.operation.buildingId==='bridge'&&life.buildings.bridge.stage===0){
            button(sheet,'life:bridge-plan:ramp',(life.v61?.bridgeType==='ramp'?'✓ ':'')+'缓坡桥 · 方便推车',0,-h/2+165,w-36,42,true,life.v61?.bridgeType==='ramp');
            button(sheet,'life:bridge-plan:straight',(life.v61?.bridgeType==='straight'?'✓ ':'')+'直桥 · 留出水岸',0,-h/2+117,w-36,42,true,life.v61?.bridgeType==='straight');
            button(sheet,'life:step:'+o.step.id,'按选定方案施工',0,-h/2+66,w-36,46);
        }else if(o.step.id==='life-06-ward')button(sheet,'life:select-bedding','我去准备床位',0,-h/2+86,w-36,50);
        else if(o.step.choices?.length){
            o.step.choices.forEach((c,i)=>button(sheet,'life:step:'+o.step.id+':'+c.id,c.label,0,-h/2+68+i*48,w-36,43));
        }else button(sheet,'life:step:'+o.step.id,o.step.verb,0,-h/2+86,w-36,50);
        if(!inspection&&!branch&&!o.step.choices?.length)localButton(sheet,'DialogueCareHelp',npc==='林医生'?'再问问护理方法':'看看这件事的目标',0,-h/2+36,w-40,36,()=>npc==='林医生'?act('life:animal:rabbit'):open('life'));
        else localButton(sheet,'ThinkLater','先看看周围',0,-h/2+23,w-40,32,()=>open('none'));
        back.node.setSiblingIndex(page.children.length-1);
        return true;
    }
    if(f.panel==='life'){
        const mainH=Math.max(470,contentH-4),content=scroll(Math.max(contentH,view.tasks==='side'?60+LIFE_SIDE_QUESTS.length*230:view.tasks==='today'?575:mainH));
        tabRow(content,'TaskTabs',[{id:'main',label:'主线'},{id:'side',label:'支线'},{id:'today',label:'今日'}],view.tasks,view.tasks==='main'?-mainH*.069:-29,id=>view.tasks=id as typeof view.tasks);
        if(view.tasks==='side'){LIFE_SIDE_QUESTS.forEach((q,i)=>sideQuestCard(content,q,-170-i*230));return true;}
        if(view.tasks==='today'){
            const welcome=card(content,'TodaySummary',-109,102);text(welcome,'Day','园区第 '+life.day+' 天',0,22,w-38,33,22,true,ink,1);text(welcome,'Summary','已安顿 '+LIFE_ANIMALS.filter(a=>life.animals[a.id].rescued).length+' 位住客 · 已建成 '+LIFE_BUILDINGS.filter(b=>life.buildings[b.id].complete).length+' 处设施',0,-18,w-38,30,14,false,muted,1);
            const links=[['panel:care','照顾伙伴','paw'],['panel:homestead','建设家园','hammer'],['panel:farm','看看菜畦','leaf'],['panel:business','安排开园','camp'],['panel:map','归园地图','map'],['panel:shop','小镇采购','box'],['panel:npcs','朋友的行程','paw'],['panel:journal','翻看归园日记','book']];
            links.forEach(([id,label,icon],i)=>{const cw=w/2-7,n=v4Plate(content,'Today-'+i,(i%2?1:-1)*w/4,-211-Math.floor(i/2)*98,cw,87,'paper',18);v4Icon(n,icon,0,15,31);text(n,'Label',label,0,-22,cw-20,28,16,true,ink,1);lifeTap(n,()=>act(id));});return true;
        }
        const heroH=mainH*.258,banner=v4Plate(content,'CurrentObjective',0,-mainH*.255,w-22,heroH,'paper',21);
        const hero=v4Node(banner,'ObjectiveHeroArt',0,0,w-30,heroH-10);hero.addComponent(Mask);uiV61Art(hero,'home-mode-vignettes',w*.22,0,heroH*1.36,heroH*1.36,0,2,1);
        text(banner,'Title',o?.chapter.title.replace(/^\d+\s*·\s*/,'').replace('，','，\n')||'这座园，由你照顾',-w*.225,17,w*.5-13,55,23,true);
        text(banner,'Reason',o?.step.label||'亲手留下的变化，都在园里。',-w*.225,-33,w*.5-13,34,14,true);
        const steps=o?.chapter.steps||[],stepH=mainH*.235,stepper=v4Node(content,'ObjectiveSteps',0,-mainH*.533,w-30,stepH),stride=stepH/3,rowH=stride-7;
        const spine=v4Node(stepper,'StepConnector',-w/2+43,0,3,stride*2).addComponent(Graphics);spine.strokeColor=v4Color('#E4BE48');spine.lineWidth=3;spine.moveTo(0,stride);spine.lineTo(0,-stride);spine.stroke();
        steps.forEach((s,i)=>{const y=stride-i*stride,done=life.completedSteps.includes(s.id),current=s.id===o?.step.id,row=v4Node(stepper,current?'CurrentStepHighlight':'StepRow-'+i,25,y,w-99,rowH),g=row.addComponent(Graphics);
            g.fillColor=v4Color(current?'#FFE59A':'#F5E7C5');g.strokeColor=v4Color(current?'#DEA829':'#FFF9E7');g.lineWidth=current?1.4:1;g.roundRect(-(w-99)/2,-rowH/2,w-99,rowH,rowH/2);g.fill();g.stroke();
            const marker=lifeCheck(stepper,'StepCheck-'+i,-w/2+43,y,done,Math.min(29,rowH-2));
            if(!done&&current){const dot=v4Node(marker,'CurrentStepDot',0,0,16,16).addComponent(Graphics);dot.fillColor=v4Color('#4D8F14');dot.circle(0,0,8);dot.fill();}
            else if(!done)v4Icon(marker,'lock',0,0,18,muted);
            text(row,'StepTitle-'+i,s.label,0,0,w-121,rowH-4,17,true,current?ink:done?'#315828':'#858765');
        });
        if(!o)text(stepper,'Ending','三位伙伴有了各自的家。\n修好的桥、菜畦和朋友的故事，\n都留在这座园里。',0,0,w-42,stepH-10,19,true,ink,1);
        const needs=v4Plate(content,'ObjectiveMaterials',0,-mainH*.725,w-30,mainH*.137,'paper',18),op=o?.step.operation;
        let item='',copy=o?'当前目标：\n'+o.step.label:'去看看朋友们，\n继续今天的生活。';
        if(op?.type==='build'){const def=LIFE_BUILDINGS.find(b=>b.id===op.buildingId),stage=def?.stages[life.buildings[op.buildingId].stage],first=stage&&Object.entries(stage.materials)[0];if(first){item=first[0];copy='需要：'+(LIFE_ITEMS.find(a=>a.id===item)?.name||item)+' ×'+first[1]+'\n背包已有 '+(life.inventory[item]||0)+' 份';}}
        else if(op?.type==='buy'){item=op.itemId;copy='需要：'+(LIFE_ITEMS.find(a=>a.id===item)?.name||item)+' ×'+op.quantity+'\n当前已有 '+(life.inventory[item]||0)+' 份';}
        else if(op?.type==='care'){item=op.itemId||(op.kind==='treat'?'medicine':LIFE_ANIMALS.find(a=>a.id===op.animalId)?.foodItem||'bedding');}
        if(item)art(needs,'item',item,-w/2+64,0,mainH*.135);else v4Icon(needs,'book',-w/2+64,0,mainH*.09);text(needs,'Need',copy,45,0,w-154,mainH*.11,15,true);
        if(o)button(content,'life:primary',f.primary?.label||'继续园长生活',0,-mainH*.866,w-64,Math.min(50,mainH*.087));
        else{const ending=v4Button(content,'ReadGardenEnding',getLifeEpilogue(life).unlocked?'读周伯留下的话':'翻看归园日记',0,-mainH*.866,w-64,Math.min(50,mainH*.087),()=>{view.journalTab='chapters';view.journalJump=true;open('journal');},{surface:'green',size:20});ending.node.addComponent(BlockInputEvents);}
        const story=v4Button(content,'ViewCurrentStory','查看故事',0,-mainH*.953,120,32,()=>open(o?'dialogue':'journal'),{surface:'quiet',size:16});story.node.addComponent(BlockInputEvents);lifeRule(story.node,0,-11,65);
        return true;
    }
    if(f.panel==='care'){
        const chosen=LIFE_ANIMALS.find(a=>a.id===(view.animal||state.selectedAnimal))||LIFE_ANIMALS[0],mainH=Math.max(470,contentH-4),content=scroll(Math.max(contentH,mainH));
        tabRow(content,'PartnerTabs',[{id:'animals',label:'动物住客'},{id:'team',label:'救援搭档'},{id:'relations',label:'人物关系'}],view.partners,-29,id=>view.partners=id as typeof view.partners);
        if(view.partners!=='animals'){
            const visits=view.partners==='team'?state.visits.filter(n=>['lin','liang','lan'].includes(n.id)):state.visits;
            visits.forEach((npc,i)=>{const n=card(content,'Partner-'+npc.id,-119-i*118,108);lifePortraitWindow(n,npc.id,-w/2+53,0,98,96);text(n,'Name',npc.name,47,30,w-133,34,22,true);lifePill(n,'Role',npc.role,47,0,w-144,24);text(n,'Memory',npc.memory,47,-31,w-132,35,12);lifeTap(n,()=>{view.npc=npc.id;open('npcs');});});
            content.getComponent(UITransform)!.setContentSize(w,60+visits.length*118);return true;
        }
        LIFE_ANIMALS.forEach((d,i)=>{const a=life.animals[d.id],h=mainH*.231,n=card(content,'Animal-'+d.id,-mainH*(.223+i*.249),h),selected=chosen.id===d.id;
            if(selected)lifeOutline(n,w-2,h);animalScene(n,d.id,-w/2+81,-2,h*1.15);
            text(n,'Name',d.name,w/2-79,h*.29,135,36,28,true);lifePill(n,'Health',a.rescued?health[a.health]:'尚未相遇',w/2-79,0,132,28,a.health==='healthy');
            text(n,'Residence',a.rescued?(resolveLifeTarget(life,a.locationId)?.label||d.environment):'故事中的下一位朋友',w/2-79,-h*.29,136,35,14,true,muted,1);
            lifeTap(n,()=>{view.animal=d.id;actions.tap?.();redraw();});
        });
        const invitation=v4Plate(content,'AnimalInvitation',0,-mainH*.868,w-20,mainH*.063,'paper',18);text(invitation,'Invitation','每一位住客，都有自己的新家',0,0,w-52,mainH*.06,17,true,ink,1);
        button(content,life.animals[chosen.id].rescued?'life:animal:'+chosen.id:'life:primary',life.animals[chosen.id].rescued?'查看'+chosen.name:'继续相遇的故事',0,-mainH*.944,w-30,Math.min(49,mainH*.086));
        return true;
    }
    if(f.panel==='animal'){
        const d=LIFE_ANIMALS.find(a=>a.id===state.selectedAnimal)||LIFE_ANIMALS[0],a=life.animals[d.id],rabbit=d.id==='rabbit';
        const content=scroll(Math.max(contentH,view.careRecord?875:735)),heroH=rabbit?227:196;
        if(rabbit)lifeScenery(content,'care-scenery',0,-heroH/2,w+4,heroH,.5,.55);else animalScene(content,d.id,0,-heroH/2,heroH+30);
        const healthBadge=v4Plate(content,'CareHealth',w/2-68,-24,128,30,a.health==='recovering'?'gold':a.health==='healthy'?'green':'paper',15);text(healthBadge,'Label',a.rescued?health[a.health]:'等待相遇',0,0,112,27,17,true,a.health==='healthy'?'#FFF5DD':ink,1);
        lifePill(content,'CareDoctor',rabbit?'林医生':'园长照护',-w/2+54,-heroH+20,94,27);
        const h=rabbit?306:279,n=card(content,'CareChecklist',-heroH-h/2+2,h);
        if(rabbit){const checks=[[life.buildings.ward.complete?'床位干燥':'床位待准备',life.buildings.ward.complete],[a.treatmentStage>=1?'护理已完成':'还没有使用护理包',a.treatmentStage>=1],[a.treatmentStage>=3?'复查已完成':'还需要一次复查',a.treatmentStage>=3]] as const;
            checks.forEach(([label,done],i)=>{text(n,'CareStep-'+i,label,-21,h/2-34-i*48,w-90,38,24,true);lifeCheck(n,'CareDone-'+i,w/2-40,h/2-34-i*48,done,29);if(i<2)lifeRule(n,0,h/2-59-i*48,w-52);});
        }else{[['饱食',a.hunger],['舒适',a.comfort],['信任',a.trust]].forEach(([label,value],i)=>{text(n,'Stat-'+i,String(label),-w/2+45,h/2-34-i*42,64,30,18,true);const bar=v4Progress(n,'AnimalStat-'+i,24,h/2-34-i*42,w-146,15);bar(Number(value)/100);text(n,'Value-'+i,String(value),w/2-28,h/2-34-i*42,33,26,13,true,muted,2);});}
        localButton(n,'CareRecords','林医生的记录 '+(view.careRecord?'⌃':'⌄'),0,-h/2+(rabbit?130:118),w-38,40,()=>{view.careRecord=!view.careRecord;redraw();});
        const action=!a.rescued?'life:primary':rabbit&&a.health==='sick'?'life:care:rabbit:treat':rabbit&&a.health==='recovering'?(a.treatmentStage<2?'life:care:rabbit:observe':'life:care:rabbit:recheck'):'life:care:'+d.id+':feed';
        const label=!a.rescued?'继续相遇的故事':rabbit&&a.health==='sick'?'按处方完成护理':rabbit&&a.health==='recovering'?(a.treatmentStage<2?'观察并记录':'请林医生复查'):'给'+d.name+'准备一餐';
        button(n,action,label,0,-h/2+70,w-36,52);const used=v4Button(n,'CareUsedItems','查看已用物品',0,-h/2+22,w-80,30,()=>{view.careRecord=true;redraw();},{surface:'quiet',size:16});used.node.addComponent(BlockInputEvents);lifeRule(used.node,0,-11,105);
        let y=Math.min(-heroH-h-12,-contentH-18);
        if(view.careRecord){const log=card(content,'CareRecordDetails',y-68,136);text(log,'RecordHeading','照护记录',0,46,w-34,29,19,true);text(log,'RecordLines','护理包使用 '+a.careCounts.treat+' 次 · 观察 '+a.careCounts.observe+' 次\n复查 '+a.careCounts.recheck+' 次 · 喂食 '+a.careCounts.feed+' 次\n'+(rabbit?'病例阶段：'+health[a.health]:d.environment),0,-14,w-36,86,14);y-=148;}
        const routine=card(content,'DailyAnimalCare',y-82,164);text(routine,'Title','日常相处',0,59,w-32,30,20,true);button(routine,'life:care:'+d.id+':clean','清理住处',-w/4,12,w/2-20,43,a.rescued&&a.health==='healthy',false);button(routine,'life:care:'+d.id+':play','安抚陪伴',w/4,12,w/2-20,43,a.rescued&&a.health==='healthy',false);
        if(rabbit)button(routine,'life:basic-feed:rabbit','免费基础干草',0,-44,w-36,41,a.rescued,false);else button(routine,'life:guide:'+a.locationId,'去看'+d.name,0,-44,w-36,41,a.rescued,false);
        content.getComponent(UITransform)!.setContentSize(w,-y+170);
        return true;
    }
    if(f.panel==='inventory'){
        const food=new Set(['rabbit-feed','monkey-feed','penguin-feed','vegetables','water']),owned=LIFE_ITEMS.filter(i=>(life.inventory[i.id]||0)>0);
        const items=owned.filter(i=>view.inventory==='all'||view.inventory==='food'&&food.has(i.id)||view.inventory==='material'&&!food.has(i.id)),selected=items.find(i=>i.id===state.selectedItem)||items[0];
        const mainH=Math.max(470,contentH-4),heroH=mainH*.17,slotH=mainH*.17,rows=Math.max(2,Math.ceil(items.length/3)),gridH=rows*slotH,gridTop=heroH+48,detailH=Math.max(200,mainH-gridTop-gridH-10),content=scroll(Math.max(contentH,gridTop+gridH+detailH+12));
        lifeScenery(content,'pharmacy-scenery',0,-heroH/2,w+4,heroH,.43,.57);
        tabRow(content,'InventoryTabs',[{id:'all',label:'全部'},{id:'food',label:'食物'},{id:'material',label:'材料'},{id:'memory',label:'纪念物'}],view.inventory,-heroH-23,id=>view.inventory=id as typeof view.inventory);
        v4Plate(content,'InventoryGrid',0,-gridTop-gridH/2,w-2,gridH+8,'paper',19);
        for(let i=0;i<Math.max(6,items.length);i++){
            const item=items[i],cw=(w-30)/3,n=v4Plate(content,'Slot-'+i,-w/2+cw/2+10+(i%3)*(cw+5),-gridTop-slotH/2-Math.floor(i/3)*slotH,cw,slotH-6,'paper',15);
            if(!item)continue;if(item.id===selected?.id)lifeOutline(n,cw,slotH-6);art(n,'item',item.id,0,8,slotH*.77);lifePill(n,'Quantity','×'+life.inventory[item.id],0,-slotH/2+18,53,23);
            n.addComponent(Button);n.on(Button.EventType.CLICK,()=>act('life:item:'+item.id));
        }
        if(selected){const h=detailH,n=card(content,'SelectedItem',-gridTop-gridH-10-h/2,h);art(n,'item',selected.id,-w/2+53,h/2-48,90);text(n,'Name',selected.name+' ×'+life.inventory[selected.id],42,h/2-25,w-140,38,20,true);
            lifePill(n,'UseType',selected.requiresPrescription?'用于米粒本次护理':food.has(selected.id)?'食物与补给':'建设与照护材料',42,h/2-61,w-144,25);lifeRule(n,0,h/2-94,w-36);
            const target=lifeItemUseTarget(life,selected.id);
            if(selected.requiresPrescription)v4Portrait(n,'rabbit',-w/2+42,h/2-116,47);else art(n,'item',selected.id,-w/2+42,h/2-116,47);
            text(n,'Place','使用地点：'+(resolveLifeTarget(life,target)?.label||'园区')+'\n靠近现场后使用',33,h/2-115,w-112,39,15,true);
            button(n,'life:use-item:'+selected.id,'前往现场使用',0,-h/2+45,w-36,39);
            text(n,'Prescription',selected.requiresPrescription?(life.prescriptions.includes(selected.requiresPrescription)?'✓ 处方已确认':'请先请林医生检查'):'按实际使用消耗，物品数量会保存',0,-h/2+13,w-38,22,12,true,muted,1);
        }else{const n=card(content,'InventoryEmpty',-gridTop-gridH-87,150);text(n,'EmptyTitle',view.inventory==='memory'?'纪念从亲手做过的事开始':'这里暂时没有物品',0,35,w-36,36,19,true,ink,1);text(n,'EmptyReason',view.inventory==='memory'?'旧铃铛与故事中的选择会留在场景里，\n归园日记记录已完成的纪念。':'购买和收获的物品会记录在背包中。',0,-4,w-38,48,14,false,muted,1);button(n,view.inventory==='memory'?'panel:journal':'panel:shop',view.inventory==='memory'?'翻看归园日记':'去小镇采购',0,-50,w-40,36,true,false);}
        return true;
    }
    if(f.panel==='homestead'){
        const current=o?.step.operation.type==='build'?o.step.operation.buildingId:LIFE_BUILDINGS.find(d=>life.flags.includes(d.unlockFlag)&&!life.buildings[d.id].complete)?.id||'warmhouse';
        const order=[current,...['warmhouse','treehouse','waterhouse'].filter(id=>id!==current),...LIFE_BUILDINGS.map(d=>d.id).filter(id=>id!==current&&!['warmhouse','treehouse','waterhouse'].includes(id))],defs=[...LIFE_BUILDINGS].sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
        const content=scroll(Math.max(contentH,420+(defs.length-1)*120));
        const summary=card(content,'ConstructionSummary',-22,40);text(summary,'ConstructionCount','工程 '+LIFE_BUILDINGS.filter(d=>life.buildings[d.id].complete).length+'/'+LIFE_BUILDINGS.length,-w/2+61,0,110,28,14,true);v4Icon(summary,'coin',21,0,21);text(summary,'Coins',String(f.coins),61,0,55,27,15,true);v4Icon(summary,'parts',w/2-70,0,21);text(summary,'Parts',String(f.parts),w/2-31,0,45,27,15,true);
        let cursor=51;
        defs.forEach((d,i)=>{
            const building=life.buildings[d.id],stage=d.stages[building.stage],unlocked=life.flags.includes(d.unlockFlag),materials=stage?[...Object.entries(stage.materials),...(stage.parts?[['parts',stage.parts] as [string,number]]:[])]:[],h=i===0?248+Math.max(1,materials.length)*35:91,n=card(content,'Build-'+d.id,-cursor-h/2,h);cursor+=h+11;
            if(i===0){lifeOutline(n,w-2,h);art(n,'building',d.id,-w/2+78,h/2-81,154);text(n,'Title',d.name,70,h/2-37,w-172,49,22,true);const phase=v4Plate(n,'Phase',70,h/2-80,w-177,31,'gold',15);text(phase,'Label',building.complete?'已经建成':'阶段 '+(building.stage+1)+' / '+d.stages.length,0,0,w-193,29,17,true,ink,1);text(n,'Description',stage?.label||d.description,70,h/2-119,w-172,44,13,true,muted);
                materials.forEach(([id,needed],j)=>{const y=h/2-178-j*35,owned=id==='parts'?f.parts:life.inventory[id]||0,row=v4Plate(n,'MaterialRow-'+id,0,y,w-32,32,'paper',16);art(row,'item',id,-w/2+43,0,43);text(row,'Material-'+id,id==='parts'?'零件':LIFE_ITEMS.find(m=>m.id===id)?.name||id,-3,0,w-148,28,16,true);text(row,'MaterialAmount-'+id,owned+' / '+needed,w/2-76,0,58,28,16,true,owned>=needed?ink:'#986333',2);lifeCheck(row,'MaterialReady-'+id,w/2-38,0,owned>=needed,23);});
                if(!stage)text(n,'CompletedDetail','已经留在园子里，可以随时去看看。',0,-3,w-40,44,16,true,ink,1);
                button(n,building.complete?'life:guide:'+d.targetId:current===d.id&&o?.step.operation.type==='build'?'life:primary':'life:build:'+d.id,building.complete?'去看看':unlocked?'前往施工':'继续故事后解锁',0,-h/2+58,w-50,48,building.complete||unlocked);
                lifePill(n,'BuildCost',stage?'本步需要 '+stage.coins+' 金币':'设施已完成',0,-h/2+18,w-78,25);
            }else{art(n,'building',d.id,-w/2+70,0,119);text(n,'Title',d.name,62,21,w-156,35,22,true);button(n,building.complete?'life:guide:'+d.targetId:'life:build:'+d.id,building.complete?'已建成 · 去看看':unlocked?'前往工程':'等待解锁',62,-20,w-164,34,building.complete||unlocked,false);}
        });content.getComponent(UITransform)!.setContentSize(w,cursor);return true;
    }
    if(f.panel==='npcs'){
        const visits=state.visits,npc=visits.find(n=>n.id===(view.npc||state.selectedNpc))||visits[0],gridH=Math.ceil(visits.length/2)*112,content=scroll(Math.max(contentH,gridH+219));
        visits.forEach((person,i)=>{const cw=w/2-6,n=v4Plate(content,'NPC-'+person.id,(i%2?1:-1)*(w/4),-54-Math.floor(i/2)*112,cw,106,'paper',19);lifePortraitWindow(n,person.id,-cw/2+39,0,76,96);text(n,'Name',person.name,37,22,cw-83,34,21,true);lifePill(n,'Place',resolveLifeTarget(life,person.targetId)?.label||person.role,37,-22,cw-83,34);if(npc?.id===person.id)lifeOutline(n,cw,106,true,'#D8A62B');lifeTap(n,()=>{view.npc=person.id;actions.tap?.();redraw();});});
        if(npc){const n=card(content,'NPCVisit',-gridH-104,199);lifePortraitWindow(n,npc.id,-w/2+75,0,138,181);lifePill(n,'ScheduleTitle',npc.name+'今天的行程',74,71,w-163,33,true);text(n,'Activity',LIFE_ACTIVITY_LABELS[npc.activity]||'正在园区忙碌',74,37,w-167,30,15,true,ink,1);text(n,'Memory','“'+npc.memory+'”',74,-11,w-167,62,15,true,ink,1);button(n,'life:npc-guide:'+npc.id,'去找'+npc.name,74,-70,w-164,46);}
        return true;
    }
    if(f.panel==='map'){
        drawLifeV61MapPanel(page,f,l,actions,{top:contentTop,bottom:contentBottom});return true;
    }
    if(f.panel==='journal'){
        const diary=f.diary,memory=diary?.memory||'home';
        const memories={home:{title:'米粒有新家了',preview:'warmhouse',locked:'把米粒接进小屋，完成第一次喂食后留影。',quote:'我们一起，把这里变成家。'},bridge:{title:'木桥修好了',preview:'bridge',locked:'亲手修好木桥后，这里会留下新的纪念。',quote:'新的路，通向新的相遇。'},harvest:{title:'第一畦鲜菜',preview:'warmhouse',locked:'完成第一次鲜菜采收和分配后留影。',quote:'每一份收成，都有自己的去处。'}};
        const current=memories[memory],available=diary?.available[memory]===true;
        const content=scroll(Math.max(contentH,life.journal.length*102+LIFE_SIDE_QUESTS.length*154+708));
        const album=card(content,'DiaryMemoryCard',-176,344),photoY=7,photoW=w-34,photoH=195;
        lifeOutline(album,w-2,344,false);v4Icon(album,'leaf',-w/2+23,139,22,'#B69838');v4Icon(album,'leaf',w/2-23,139,22,'#B69838');
        const stitches=v4Node(album,'AlbumStitching',0,0,w-24,320).addComponent(Graphics);stitches.strokeColor=v4Color('#DEBD73');stitches.lineWidth=.8;for(let xx=-w/2+25;xx<w/2-24;xx+=13){stitches.moveTo(xx,159);stitches.lineTo(Math.min(xx+8,w/2-25),159);stitches.moveTo(xx,-159);stitches.lineTo(Math.min(xx+8,w/2-25),-159);}for(let yy=-148;yy<149;yy+=13){stitches.moveTo(-w/2+12,yy);stitches.lineTo(-w/2+12,Math.min(yy+8,149));stitches.moveTo(w/2-12,yy);stitches.lineTo(w/2-12,Math.min(yy+8,149));}stitches.stroke();
        const stamp=v4Node(album,'MemoryStamp',0,139,w-80,44).addComponent(Graphics);stamp.strokeColor=v4Color('#C38B2A');stamp.lineWidth=1.4;stamp.roundRect(-(w-80)/2,-22,w-80,44,14);stamp.stroke();
        text(album,'MemoryTitle',available?current.title:'归园的第一份纪念',0,139,w-38,44,25,true,'#8C601E',1);
        const photo=v4Plate(album,'DiaryPhotoMount',0,photoY,photoW+6,photoH+6,'paper',9);
        if(diary?.frame){const ornament=photo.addComponent(Graphics);ornament.strokeColor=v4Color(diary.frame.bodyColor);ornament.lineWidth=5;ornament.roundRect(-photoW/2-1,-photoH/2-1,photoW+2,photoH+2,9);ornament.stroke();
            [[-1,-1],[-1,1],[1,-1],[1,1]].forEach(([a,b])=>v4Icon(photo,'leaf',a*(photoW/2-7),b*(photoH/2-7),22,diary.frame!.accentColor));}
        const drawPhoto=(p:Node,source:SpriteFrame,bw:number,bh:number,cy=0)=>{
            const r=source.rect,ratio=bw/bh;let sw=r.width,sh=r.height;if(sw/sh>ratio)sw=sh*ratio;else sh=sw/ratio;
            const cropped=new SpriteFrame();cropped.texture=source.texture;cropped.rect=new Rect(r.x+(r.width-sw)/2,r.y+(r.height-sh)/2,sw,sh);cropped.originalSize=new Size(sw,sh);cropped.offset=new Vec2(0,0);
            const n=v4Node(p,'RealGamePhoto',0,cy,bw,bh),s=n.addComponent(Sprite);s.sizeMode=Sprite.SizeMode.CUSTOM;s.spriteFrame=cropped;n.once(Node.EventType.NODE_DESTROYED,()=>cropped.destroy());
        };
        const image=diary?.photos[memory];
        if(image)drawPhoto(photo,image,photoW-10,photoH-10);
        else{
            if(memory==='harvest')art(photo,'item','vegetables',0,27,90);else art(photo,'building',current.preview,0,27,116);
            const message=!available?current.locked:diary?.status==='capturing'?'正在园区里留影…':'这次留影未完成，可以重新拍摄。';
            text(photo,'PhotoStatus',message,0,-60,photoW-27,53,14,false,muted,1);
        }
        const corners=v4Node(photo,'PhotoCorners',0,0,photoW,photoH).addComponent(Graphics);corners.fillColor=v4Color('#FBE4AA');corners.strokeColor=v4Color('#DCB26B');corners.lineWidth=.7;for(const [sx,sy]of [[-1,-1],[-1,1],[1,-1],[1,1]]){const xx=sx*(photoW/2-2),yy=sy*(photoH/2-2);corners.moveTo(xx,yy);corners.lineTo(xx-sx*23,yy);corners.lineTo(xx,yy-sy*23);corners.close();corners.fill();corners.stroke();}
        const achieved=memory==='home'?[life.completedSteps.includes('life-06-ward')?'✓ 床位已铺好':'床位待准备',life.completedSteps.includes('life-15-feed')?'✓ 第一次喂食完成':'等待第一次喂食'].join('  ·  ')
            :memory==='bridge'?(life.buildings.bridge.complete?'✓ 木桥已经连通':'木桥正在等待修建'):'采收 '+life.crops.harvests+' 次 · 亲手决定鲜菜去处';
        text(album,'MemoryFacts',achieved,0,-112,w-32,28,13,true,ink,1);
        const quoteWash=v4Node(album,'MemoryQuoteWash',0,-144,w-63,25).addComponent(Graphics);quoteWash.fillColor=v4Color('#E8E1A3',150);quoteWash.roundRect(-(w-63)/2,-12.5,w-63,25,12);quoteWash.fill();text(album,'MemoryQuote',current.quote,0,-144,w-34,33,18,true,ink,1);
        const others=(['home','bridge','harvest'] as const).filter(id=>id!==memory);
        others.forEach((id,i)=>{const cw=w/2-7,cy=-410,n=v4Plate(content,'DiaryThumbnail-'+id,(i?1:-1)*w/4,cy,cw,110,'paper',17),unlocked=diary?.available[id]===true;
            const photo=diary?.photos[id];if(photo)drawPhoto(n,photo,cw-16,70,11);else if(id==='harvest')art(n,'item','vegetables',0,11,68);else art(n,'building',memories[id].preview,0,11,83);
            text(n,'Name',memories[id].title+(unlocked?'':' · 未完成'),0,-39,cw-12,25,13,true,ink,1);
            n.addComponent(Button);n.on(Button.EventType.CLICK,()=>act('journal:memory:'+id));n.addComponent(BlockInputEvents);
        });
        text(content,'PhotoOrigin',available?'当前纪念留影 · 使用此刻园区画面':'亲手做过的事，才会写进纪念册',0,-485,w-28,26,12,false,muted,1);
        button(content,diary?.status==='ready'?'journal:share':'journal:retry',diary?.status==='ready'?'分享这张合影':diary?.status==='capturing'?'正在留影…':available?'重新拍摄留影':'完成安家后留影',0,-527,w-24,51,available&&diary?.status!=='capturing');
        button(content,'panel:none','继续园长生活',0,-585,w-34,46,true,false);
        let y=-651;
        tabRow(content,'JournalTabs',[{id:'memories',label:'园长手记'},{id:'stories',label:'人物故事'},{id:'chapters',label:'章节回顾'}],view.journalTab,y,id=>view.journalTab=id as typeof view.journalTab);y-=39;
        if(view.journalTab==='memories'){
            if(!life.journal.length){note(content,'从接过钥匙开始，每一步都会留在这里。',y-35);y-=80;}
            life.journal.slice().reverse().forEach((entry,i)=>{const n=card(content,'Entry-'+i,y-52,100);v4Icon(n,'book',-w/2+28,0,28);text(n,'Record',entry,18,0,w-83,83,14);y-=111;});
        }else if(view.journalTab==='stories'){
            LIFE_SIDE_QUESTS.forEach(q=>{sideQuestCard(content,q,y-109);y-=230;});
            (f.cards||[]).filter(c=>c.id.startsWith('visitor-memory-')).forEach(c=>{genericCard(content,c,y-88,176);y-=188;});
        }else{
            const epilogue=getLifeEpilogue(life);
            if(epilogue.unlocked){const intro=card(content,'StoryEpilogue',y-104,202);text(intro,'EndingTitle',epilogue.title,0,70,w-34,41,27,true,ink,1);text(intro,'EndingIntroduction',epilogue.introduction,0,-12,w-40,121,16);y-=216;
                epilogue.memories.forEach(m=>{const n=card(content,'EndingMemory-'+m.id,y-79,150);text(n,'Title',m.title,0,49,w-34,33,20,true);text(n,'Consequence',m.text,0,-14,w-38,93,14);y-=162;});
                const continuation=card(content,'StoryContinuation',y-77,146);text(continuation,'Text',epilogue.continuation,0,0,w-40,120,15);y-=160;
            }
            getLifeChronicle(life).forEach(chapter=>{const visible=chapter.steps.filter(step=>step.completed),h=chapter.status==='locked'?94:126+visible.length*88,n=card(content,'ChapterReview-'+chapter.id,y-h/2,h);
                text(n,'ChapterTitle',chapter.title,0,h/2-28,w-35,36,21,true);lifePill(n,'ChapterStatus',chapter.status==='completed'?'已完成':chapter.status==='current'?'进行中':'故事还在前方',0,h/2-61,w-75,25,chapter.status==='completed');
                if(chapter.status!=='locked'){text(n,'Summary',chapter.summary,0,h/2-98,w-38,53,13,false,muted);visible.forEach((step,i)=>{const py=h/2-154-i*88;lifeCheck(n,'Remembered-'+step.id,-w/2+25,py+8,true,20);text(n,'StepTitle-'+step.id,step.title,16,py+16,w-77,30,16,true);text(n,'Outcome-'+step.id,step.outcome,16,py-23,w-77,52,13);});}y-=h+12;
            });
        }
        content.getComponent(UITransform)!.setContentSize(w,-y+12);if(view.journalJump){content.parent!.getComponent(ScrollView)!.scrollToOffset(new Vec2(0,629),0);view.journalJump=false;}return true;
    }
    if(f.panel==='farm'){
        const content=scroll(Math.max(contentH,500)),n=card(content,'FarmState',-126,244);art(n,'item','vegetables',-w/2+66,39,124);text(n,'Title','第一畦鲜菜',55,72,w-158,37,23,true);text(n,'Status',{empty:'等待播种',planted:'等待浇水',watered:'行动后生长',ready:'可以采收'}[life.crops.status]||'照料菜畦',55,30,w-158,36,15,true,muted);
        text(n,'Copy','照护和建设推动生长，离线不会扣除收成。',0,-25,w-36,50,14);
        const id=life.v61?.firstHarvest.status==='picked'?'panel:harvest':life.crops.status==='empty'?'life:plant':life.crops.status==='planted'?'life:water':life.crops.status==='ready'?(life.v61?.firstHarvest.status==='unseen'?'panel:harvest':'life:harvest'):'life:primary';
        button(n,id,life.v61?.firstHarvest.status==='picked'?'继续分配鲜菜':life.crops.status==='ready'?'亲手采收':'继续照料',0,-87,w-36,47);
        genericCard(content,{id:'PlotTwo',title:life.v61?.secondPlot?'二号田已开放':'二号田',description:'使用普通物资也能补开，之后每轮多收一份。',action:{id:'life:expand-plot',label:life.v61?.secondPlot?'已经开放':'8金币 + 1零件 + 1木料',enabled:!life.v61?.secondPlot}},-350,180);
        return true;
    }
    if(f.panel==='business'){
        const extras=(f.cards||[]).filter(c=>!['life-business','life-policy'].includes(c.id)),mainH=Math.max(470,contentH-4),content=scroll(Math.max(contentH,mainH+100+extras.length*238));
        const readyAnimals=LIFE_ANIMALS.every(d=>{const a=life.animals[d.id];return a.rescued&&a.health==='healthy'&&a.hunger>=18&&a.cleanliness>=18&&a.comfort>=15;}),todayDone=life.business.lastOpenDay===life.day;
        const stats=card(content,'VisitorSummary',-23,44);text(stats,'Visitors','累计接待 '+life.business.visitors+' 位',-w/4,0,w/2-14,32,15,true,ink,1);text(stats,'AnimalReadiness',readyAnimals?'动物状态良好':'先照顾好住客',w/4,0,w/2-14,32,15,true,ink,1);
        const visitorH=mainH*.36;lifeScenery(content,'visitor-scenery',0,-48-visitorH/2,w+4,visitorH,.5,.54);
        const options=[{id:'quiet',title:'安静参观',description:'沿步道看看动物的新家',art:'quiet-path'},{id:'guided',title:'观察讲解',description:'听一段今日归园故事',art:'visitor-gate'}];
        options.forEach((option,i)=>{const h=mainH*.135,n=card(content,'VisitorPolicy-'+option.id,-mainH*(.513+i*.151),h),chosen=life.business.policy===option.id;if(option.id==='guided')v4Icon(n,'book',-w/2+45,0,58);else art(n,'building',option.art,-w/2+42,0,78);text(n,'Title',option.title,18,16,w-139,34,24,true);text(n,'Description',option.description,18,-19,w-139,31,14,true);lifeCheck(n,'PolicySelected',w/2-28,0,chosen,28);if(chosen)lifeOutline(n,w-2,h);lifeTap(n,()=>act('life:policy:'+option.id));});
        const route=card(content,'VisitorRoute',-mainH*.779,mainH*.067);text(route,'Route',life.business.policy==='quiet'?'路线：游客入口 → 静养步道':'路线：游客入口 → 草坪 → 水岸',0,0,w-24,32,15,true,ink,1);
        button(content,'life:open',todayDone?'今天已完成接待':'开始今日接待',0,-mainH*.875,w-42,mainH*.087,!todayDone);
        text(content,'ReceptionRule',todayDone?'今天的收入已结算，来访故事仍可继续。':'每天接待一批来客，照护与园务始终保留。',0,-mainH*.952,w-32,30,13,false,muted,1);
        const budget=card(content,'VisitorRevenue',-mainH-45,54);text(budget,'Ledger','累计收入 '+life.business.totalRevenue+' 金币 · 口碑 '+life.business.reputation,0,0,w-30,33,15,true,ink,1);
        extras.forEach((c,i)=>genericCard(content,c,-mainH-207-i*238,222));content.getComponent(UITransform)!.setContentSize(w,mainH+100+extras.length*238);return true;
    }
    // Business and secondary legacy cards still use authoritative action lists,
    // with larger, scrollable illustrated cards instead of densely stacked text.
    const cards=f.cards||[],content=scroll(Math.max(contentH,cards.length*204+65));
    if(f.panel==='business')text(content,'Heading','累计收入 '+life.business.totalRevenue+' · 园区金币 '+f.coins,0,-24,w-30,36,16,true,ink,1);
    cards.forEach((c,i)=>genericCard(content,c,-145-i*204,190));
    return true;
}

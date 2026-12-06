import {BlockInputEvents,Graphics,Mask,Node,Rect,ScrollView,Size,Sprite,SpriteFrame,UITransform,Vec2} from 'cc';
import type {WorldV4HUDFrame,WorldV4HUDActions,WorldV4Panel,WorldV4Card} from '../v4/WorldV4HUD';
import {v4Button,v4Color,v4Icon,v4Node,v4Plate,v4Text} from '../v4/WorldV4UIArt';
import {referencePageGate} from '../../ui/UIReferenceAtlas';
import type {ReferenceRect} from '../../ui/UIReferenceAtlas';
import {roundedReferencePolygon} from '../../ui/ReferenceAlphaSpec';
import {uiV61Art} from '../../ui/UIV61Assets';
import {lifeArt,lifeCheck,lifePanelView,lifePortraitWindow} from './LifeV61Layout';
import {LIFE_ANIMALS,LIFE_SIDE_QUESTS} from './LifeContent';
import {LIFE_REGIONS} from './LifeLocations';
import {getLifeObjective} from './LifeCore';
import {LIFE_ACTIVITY_LABELS} from './LifeSession';
import {getLifeChronicle,getLifeEpilogue} from './LifeNarrative';
import {resolveLifeTarget} from './LifeServicePoints';
import {StorySurface,storyBind,storySubtract,sr,type StorySpace} from './LifeReferenceStorySurface';
import {LIFE_R5_REFERENCE_PIXELS} from './LifeReferenceR5';
import {buildLifeReferenceHistory} from './LifeReferenceHistory';

/** Source rectangles are measured in the original approved files, never in a
 * resized preview. Exported for source-to-node layout and touch QA. */
export const STORY_REFERENCE_PIXELS={
 placement:{width:852,height:1846,title:sr(124,132,604,115),instructions:sr(86,254,678,91),
  sheltered:sr(49,1352,376,124),near:sr(432,1353,374,124),cancel:sr(80,1499,306,105),rotate:sr(452,1499,331,104),confirm:sr(73,1627,706,134)},
 business:{width:852,height:1846,title:sr(94,121,670,130),body:sr(0,255,852,1396),summary:sr(23,256,808,94),
  quiet:sr(17,925,819,195),guided:sr(18,1127,814,179),route:sr(67,1313,722,95),start:sr(75,1421,706,132),rule:sr(164,1557,529,56),nav:sr(12,1663,828,161)},
 journal:{width:852,height:1846,back:sr(29,90,86,84),title:sr(175,77,504,196),body:sr(0,274,852,1572),album:sr(5,275,841,951),
  stamp:sr(173,299,501,153),photo:sr(80,459,710,529),facts:sr(106,1012,651,73),quote:sr(172,1102,532,75),
  thumb0:sr(53,1244,356,245),thumb1:sr(443,1244,361,245),share:sr(148,1513,557,132),resume:sr(182,1653,490,100),historyTop:1886},
 map:{width:852,height:1846,title:sr(157,94,544,130),forest:sr(300,319,218,92),town:sr(590,271,221,68),farm:sr(49,511,238,103),clinic:sr(525,531,305,128),here:sr(360,958,186,100),
  detail:sr(7,1317,838,460),portrait:sr(39,1325,244,239),name:sr(276,1353,357,93),badge:sr(638,1364,166,71),copy:sr(280,1445,505,70),travel:sr(46,1556,443,129),walk:sr(499,1560,311,120),rule:sr(251,1696,375,57)},
 npcs:{width:899,height:1750,back:sr(26,98,90,86),title:sr(186,27,520,180),body:sr(8,220,884,1314),
  cards:[sr(14,224,436,270),sr(457,227,427,267),sr(18,500,429,262),sr(455,499,431,264),sr(18,768,429,261),sr(454,766,432,265)],
  detail:sr(6,1036,888,492),portrait:sr(38,1074,395,423),schedule:sr(479,1071,361,83),activity:sr(485,1162,336,70),memory:sr(478,1240,355,112),visit:sr(449,1366,410,117),nav:sr(10,1544,880,156)},
 choice:{width:852,height:1847,title:sr(107,22,643,203),quote:sr(3,811,846,198),porch:sr(28,997,397,486),cabinet:sr(431,997,394,487),tick:sr(344,984,80,81),
  confirm:sr(124,1520,607,136),cancel:sr(334,1670,185,67)},
} as const;
const INK='#214E25';
// Map tags include a separate-looking pointer below their capsule. A rounded
// rectangle would either keep a block of landscape or trim that pointer.
const MAP_PIN_EDGES={
 forest:[[331,319],[344,322],[352,331],[489,329],[502,334],[513,344],[518,353],[514,368],[505,377],[435,380],[432,396],[420,410],[407,397],[405,380],[353,381],[343,384],[328,383],[312,376],[303,363],[300,350],[306,334],[318,323]],
 town:roundedReferencePolygon(STORY_REFERENCE_PIXELS.map.town,34),
 orchard:[[87,512],[104,517],[257,514],[272,519],[282,533],[286,550],[280,565],[266,575],[185,575],[185,588],[170,612],[154,590],[151,575],[107,577],[90,580],[71,573],[57,560],[51,546],[54,530],[67,517]],
 'life-clinic':[[568,531],[591,536],[603,541],[787,534],[808,541],[821,553],[825,573],[818,590],[803,602],[681,604],[681,619],[665,652],[658,657],[642,632],[635,616],[639,604],[595,604],[580,611],[560,610],[542,601],[530,586],[525,570],[531,549],[547,535]],
 camp:[[388,960],[522,962],[536,969],[544,982],[543,1000],[532,1010],[461,1015],[461,1029],[447,1056],[430,1033],[428,1015],[389,1015],[372,1008],[362,996],[361,981],[371,968]],
} as const;
// The paper perimeter and six leaves were traced on original 13. Only opaque
// UI pixels survive the stencil; no piece of its painted world is used in 3D.
const PLACEMENT_TITLE_EDGE=[[126.5,210],[134,201.5],[145,196.5],[151,196.5],[158,194.5],[165,196.5],[167.5,196],[167,193.5],[155,186.5],[144.5,176],[137.5,167],[132.5,158],[133,156.5],[141,154.5],[153,154.5],[159,156.5],[164,156.5],[173,160.5],[180,166.5],[183,166.5],[188.5,157],[197,148.5],[199,148.5],[200,146.5],[206,142.5],[211,141.5],[215,138.5],[226,136.5],[290,136.5],[291,135.5],[292,136.5],[445,136.5],[446,135.5],[449,136.5],[595,136.5],[598,135.5],[599,136.5],[629,137.5],[638,141.5],[641,141.5],[654,149.5],[664.5,161],[671,176.5],[674,176.5],[680,167.5],[696,157.5],[708,154.5],[717,154.5],[718.5,158],[714.5,171],[704.5,186],[697,191.5],[694.5,194],[694.5,196],[711,196.5],[719,200.5],[724.5,207],[725.5,210],[720,214.5],[707,220.5],[700,222.5],[686,221.5],[686.5,230],[685,232.5],[675,231.5],[668,228.5],[662,223.5],[660,223.5],[648,234.5],[641,238.5],[627,242.5],[224,242.5],[210,238.5],[199,232.5],[194,227.5],[190,227.5],[185,230.5],[174,230.5],[173,231.5],[172,230.5],[164,230.5],[166.5,225],[166,221.5],[164,220.5],[152,220.5],[130,212.5]] as const;

export function buildLifeReferenceStoryPanel(parent:Node,f:WorldV4HUDFrame,actions:WorldV4HUDActions):boolean{
 if(!f.lifeView)return false;
 if(buildLifeReferenceHistory(parent,f,actions,()=>{buildLifeReferenceStoryPanel(parent,f,actions);}))return true;
 const id=f.panel==='dialogue'&&f.lifeView.storyChoice?'choice':f.panel;
 if(!['placement','business','journal','map','npcs','choice'].includes(id)||id==='map'&&f.activity!=='life')return false;
 const state=f.lifeView,life=state.life,view=lifePanelView(parent.parent||parent);
 const boardName={placement:'reference-13',business:'reference-15',journal:'reference-16',map:'reference-25',npcs:'reference-26',choice:'reference-34'} as const;
 const key=id as keyof typeof boardName,c=STORY_REFERENCE_PIXELS[key],b=new StorySurface(parent,boardName[key],c.width,c.height,'V61Page-'+f.panel,key==='placement');
 const page=b.page,act=(action:string)=>{actions.tap?.();actions.action(action);},open=(panel:string)=>{actions.tap?.();actions.panel(panel as WorldV4Panel);};
 const redraw=()=>{page.removeFromParent();page.destroy();buildLifeReferenceStoryPanel(parent,f,actions);};
 const gate=()=>referencePageGate(page,boardName[key]);
 const continuation=(space:StorySpace,card:WorldV4Card,y:number,height=350)=>{
  const n=v4Plate(space.parent,card.id,space.dx, c.height/2-y-height/2+space.dy,790,height,'paper',38);n.addComponent(BlockInputEvents);
  v4Text(n,'Title',card.title,0,height/2-58,720,82,43,INK,true,1);
  v4Text(n,'Description',[card.subtitle,card.description,card.footnote].filter(Boolean).join('\n'),0,15,720,height-190,31,INK,false,0);
  const aa=[...(card.action?[card.action]:[]),...(card.actions||[])];aa.forEach((a,i)=>v4Button(n,a.id,a.label,aa.length===1?0:(i%2?1:-1)*190,-height/2+65+Math.floor(i/2)*95,aa.length===1?690:365,85,()=>act(a.id),{enabled:a.enabled!==false,surface:a.tone==='secondary'?'paper':'green',size:34}));
  return n;
 };

 if(key==='placement'){
  const p=STORY_REFERENCE_PIXELS.placement;
  b.masked('PageHeading',p.title,54,undefined,PLACEMENT_TITLE_EDGE);
  b.masked('PlacementInstructions',p.instructions,41,undefined,undefined,sr(88,258,674,82));
  const options=[['sheltered',p.sheltered],['near-care',p.near]] as const;
  options.forEach(([choice,r])=>{
   // Both states use the same source capsule. Source selection and text are
   // separated so an unselected location cannot keep the baked green tick.
   const selected=state.previewChoice===choice,edge=choice==='sheltered'?sr(53,1358,366,112):sr(438,1361,362,110),n=b.masked('life:house-preview:'+choice,r,55,undefined,undefined,edge,choice==='sheltered'&&!selected?p.near:r);
   storyBind(n,()=>act('life:house-preview:'+choice));
   if(choice==='sheltered'&&!selected){
    b.replace('ShelteredLabel','背风安静',sr(r.x+38,r.y+25,r.width-76,65),sr(463,1390,20,60),48);
   }
   if(selected){const border=b.node('ChosenOrientation',r);
    if(choice==='near-care'){const g=border.addComponent(Graphics);g.strokeColor=v4Color('#FBE276');g.lineWidth=5;g.roundRect(-r.width/2+8,-r.height/2+8,r.width-16,r.height-16,53);g.stroke();const tick=b.node('OrientationTick',sr(r.x+r.width-75,r.y+33,49,49));lifeCheck(tick,'Selected',0,0,true,49);}
   }
  });
  const cancel=b.masked('life:house-cancel',p.cancel,45.5,undefined,undefined,sr(84,1505,294,91));storyBind(cancel,()=>act('life:house-cancel'));
  const rotate=b.masked('life:house-rotate',p.rotate,45.5,undefined,undefined,sr(458,1505,317,91));storyBind(rotate,()=>act('life:house-rotate'));
  const confirm=b.masked('life:house-confirm',p.confirm,60,undefined,undefined,sr(79,1634,693,120));storyBind(confirm,()=>act('life:house-confirm'));
  referencePageGate(confirm,boardName[key],{local:true});return true;
 }
 if(key==='business'){
  const p=STORY_REFERENCE_PIXELS.business,extras=(f.cards||[]).filter(x=>!['life-business','life-policy'].includes(x.id));
  b.background(sr(0,0,852,1846),[p.title,p.body,p.nav]);b.art('PageHeading',p.title);b.nav(p.nav,open);
  const scroll=b.scroll(p.body,p.body.height+190+extras.length*390),s=scroll.space;
  b.background(p.body,[p.summary,p.quiet,p.guided,p.route,p.start,p.rule],s,'VisitorBackdrop');
  b.art('VisitorSummary',p.summary,undefined,s,{radius:p.summary.height/2});
  const ready=LIFE_ANIMALS.every(d=>{const a=life.animals[d.id];return a.rescued&&a.health==='healthy'&&a.hunger>=18&&a.cleanliness>=18&&a.comfort>=15;}),done=life.business.lastOpenDay===life.day;
  b.replace('Visitors','累计接待 '+life.business.visitors+' 位',sr(138,278,264,51),sr(393,281,14,48),38,s);
  if(!ready)b.replace('AnimalReadiness','先照顾好住客',sr(532,279,263,52),sr(791,281,12,48),39,s);
  const options=[{id:'quiet',r:p.quiet,title:sr(304,955,396,72),desc:sr(309,1035,385,52),art:sr(52,950,205,151)},
   {id:'guided',r:p.guided,title:sr(305,1146,394,69),desc:sr(310,1219,384,54),art:sr(45,1148,218,143)}];
  options.forEach(option=>{
   const selected=life.business.policy===option.id,source=selected?p.quiet:p.guided;
   // A state swap keeps the scenery at this destination. The source card's
   // rounded foreground must not leave the rectangular background cut empty
   // or bring the other row's scene along with it.
   if(source!==option.r)b.art('VisitorPolicyDestinationPaper-'+option.id,option.r,option.r,s);
   b.button('VisitorPolicy-'+option.id,option.r,()=>act('life:policy:'+option.id),true,s,source,{radius:49});
   b.art('PolicyArt-'+option.id,option.art,option.art,s);b.art('PolicyTitle-'+option.id,option.title,option.title,s);b.art('PolicyDescription-'+option.id,option.desc,option.desc,s);
   // Use original check art at the same relative position for either policy.
   const circle=sr(720,option.r.y+(option.r.height-72)/2,72,72);b.art('PolicySelected-'+option.id,circle,selected?sr(718,987,76,76):sr(718,1179,76,76),s,{radius:38});
  });
  b.art('VisitorRoute',p.route,undefined,s,{radius:p.route.height/2});
  b.replace('Route',life.business.policy==='quiet'?'路线：游客入口 → 静养步道':'路线：游客入口 → 草坪 → 水岸',sr(151,1336,559,48),sr(150,1336,9,48),34,s);
  b.button('life:open',p.start,()=>act('life:open'),!done,s);
  if(done)b.replace('ReceptionActionLabel','今天已完成接待',sr(154,1441,553,90),sr(154,1441,12,90),51,s,'#FFF8DE');
  b.replace('ReceptionRule',done?'今天的收入已结算，来访故事仍可继续。':'每天接待一批来客，照护与园务始终保留。',p.rule,sr(249,1557,9,56),28,s);
  continuation(s,{id:'VisitorRevenue',title:'今日账本',description:'累计收入 '+life.business.totalRevenue+' 金币 · 口碑 '+life.business.reputation},1670,180);
  extras.forEach((card,i)=>continuation(s,card,1870+i*390,370));
  scroll.content.getComponent(UITransform)!.setContentSize(852,1870+extras.length*390-p.body.y);gate();return true;
 }

 if(key==='npcs'){
  const p=STORY_REFERENCE_PIXELS.npcs,npc=state.visits.find(n=>n.id===(view.npc||state.selectedNpc))||state.visits[0];
  b.background(sr(0,0,899,1750),[p.back,p.title,p.body,p.nav]);b.button('CloseLifePanel',p.back,()=>open('none'));b.art('PageHeading',p.title);b.nav(p.nav,open);
  const scroll=b.scroll(p.body,p.body.height),s=scroll.space;b.background(p.body,[...p.cards,p.detail],s);
  const samplePlaces=['营地门廊','营地巡诊点','木桥工地','青禾小镇','风铃林地','晨露农场'];
  const placeRects=[sr(306,382,123,37),sr(718,381,140,38),sr(296,644,132,39),sr(719,645,141,39),sr(296,913,124,35),sr(730,913,130,39)];
  const placeBlank=[sr(302,382,3,37),sr(715,381,3,38),sr(291,644,3,39),sr(730,645,3,39),sr(292,913,3,39),sr(733,913,3,39)];
  state.visits.forEach((person,i)=>{const r=p.cards[i];if(!r)return;
   b.button('NPC-'+person.id,r,()=>{view.npc=person.id;actions.tap?.();redraw();},true,s);
   if(i===0&&npc?.id!=='zhou'){
    // Replace only the first card's originally selected rim with the neutral
    // edge from the neighbouring card; keep Zhou's portrait and lettering.
    storySubtract(r,[sr(r.x+22,r.y+19,r.width-44,r.height-40)]).forEach((edge,j)=>b.art('NeutralZhouRim-'+j,edge,sr(p.cards[1].x+(edge.x-r.x)*p.cards[1].width/r.width,p.cards[1].y+(edge.y-r.y)*p.cards[1].height/r.height,edge.width*p.cards[1].width/r.width,edge.height*p.cards[1].height/r.height),s,{polygon:roundedReferencePolygon(p.cards[1],52)}));
   }
   const resolved=resolveLifeTarget(life,person.targetId),short:Record<string,string>={'life-arrival':'营地门廊','life-bridge':'木桥工地','life-garden':'晨露农场','life-market':'青禾种子铺','life-pool':'康复浅池','life-warmhouse':'暖芽照护棚','life-orchard':'果树与树屋','life-staff':'巡护驿站','life-visitors':'游客入口','life-home':'幼兽草坪','life-quiet':'静养步道'};
   const label=short[person.targetId]||(person.targetId==='life-pharmacy'&&resolved?.region==='town'?'青禾小镇':resolved?.label||person.role);
   if(label!==samplePlaces[i])b.replace('Place-'+person.id,label,placeRects[i],placeBlank[i],27,s);
   if(npc?.id===person.id){const outline=b.node('SelectionBorder-'+person.id,r,s);if(i!==0){const g=outline.addComponent(Graphics);g.strokeColor=v4Color('#FBE171');g.lineWidth=7;g.roundRect(-r.width/2+7,-r.height/2+7,r.width-14,r.height-14,52);g.stroke();}const node=scroll.content.children.find(n=>n.name==='NPC-'+person.id);if(node)v4Node(node,'SelectionBorder',0,0,r.width,r.height);}
  });
  b.art('NPCVisit',p.detail,undefined,s,{radius:58});
  if(npc){
   if(npc.id!=='zhou'){b.art('NPCPortraitBlank',p.portrait,sr(438,1411,12,60),s);const at=b.pos(p.portrait,s);lifePortraitWindow(s.parent,npc.id,at.x,at.y,p.portrait.width,p.portrait.height);}
   const schedule=npc.name+'今天的行程';if(npc.id!=='zhou')b.replace('ScheduleTitle',schedule,sr(511,1085,296,52),sr(508,1132,294,9),38,s,'#FFF8DC');
   b.replace('Activity',LIFE_ACTIVITY_LABELS[npc.activity]||'正在园区忙碌',sr(565,1176,239,45),sr(560,1176,5,45),31,s);
   b.replace('Memory','“'+npc.memory+'”',sr(513,1247,310,102),sr(491,1247,12,102),31,s);
   b.button('life:npc-guide:'+npc.id,p.visit,()=>act('life:npc-guide:'+npc.id),true,s);
   if(npc.id!=='zhou')b.replace('VisitLabel','去找'+npc.name,sr(493,1390,323,65),sr(477,1388,14,65),51,s,'#FFF8DC');
  }
  gate();return true;
 }

 if(key==='choice'){
  const choice=state.storyChoice!;if(!choice)return false;const p=STORY_REFERENCE_PIXELS.choice,bell=choice.questId.includes('bell');
  b.background(sr(0,0,852,1847),[p.title,p.quote,p.porch,p.cabinet,p.tick,p.confirm,p.cancel]);b.art('PageHeading',p.title);b.art('StoryChoiceQuotation',p.quote,undefined,undefined,{radius:66});
  b.art('UnselectedBadgeBackdrop',sr(344,984,80,13),sr(264,984,80,13));
  if(!bell&&choice.title!=='周伯的旧铃铛')b.replace('ChoiceTitle',choice.title,sr(223,103,410,73),sr(211,108,9,61),54);
  if(!bell){b.art('DifferentStoryBackdrop',sr(0,225,852,586),sr(0,760,852,35));const at=b.pos(sr(215,270,422,490));lifeArt(page,'npc',choice.speaker,at.x,at.y,510);}
  if(choice.dialogue!=='给它找个家，也给这里留点声音。')b.replace('StoryText',choice.dialogue,sr(111,870,647,71),sr(180,948,489,9),39);
  choice.choices.forEach((option,i)=>{
   const source=i===0?p.porch:p.cabinet,dest=sr(i%2?p.cabinet.x:p.porch.x,p.porch.y+Math.floor(i/2)*500,source.width,source.height),selected=choice.selectedChoice===option.id;
   // The left source card includes a baked selected badge and green rim.
   // Reusing its complete rectangle as backing would reveal that old state
   // through the neutral card's transparent corners. Only the neighbouring
   // blank destination paper belongs underneath the reused foreground.
   if(dest.x!==p.cabinet.x||dest.y!==p.cabinet.y||dest.width!==p.cabinet.width||dest.height!==p.cabinet.height)
    b.art('ChoicePreviewDestinationPaper-'+option.id,dest,sr(4,p.porch.y,20,p.porch.height));
   const cardNode=b.button('ChoicePreview-'+option.id,dest,()=>act('life:side-preview:'+option.id),true,undefined,p.cabinet);
   const picture=sr(dest.x+21,dest.y+18,dest.width-42,251);
   if(bell&&option.id==='porch'){b.art('ChoiceArtBlank-porch',picture,sr(444,1486,374,25));const at=b.pos(picture);const image=uiV61Art(page,'bell-porch-unselected',at.x,at.y,picture.width,picture.height);image.name='ChoiceArt-porch';referencePageGate(image,'bell-porch-unselected',{local:true});}
   else if(bell&&option.id==='cabinet')b.art('ChoiceArt-'+option.id,picture,sr(450,1015,351,251));
   else{b.art('ChoiceArtPaper-'+option.id,picture,sr(444,1486,374,25));const at=b.pos(picture);lifeArt(page,'item',option.id.includes('seed')?'seeds':option.id.includes('food')?'vegetables':'bell',at.x,at.y,200);}
   const label=sr(dest.x+71,dest.y+277,dest.width-130,64),description=sr(dest.x+57,dest.y+353,dest.width-112,103);
   const originalLabel=option.id==='porch'?'挂在门廊':option.id==='cabinet'?'放进纪念柜':'';
   if(bell&&option.label===originalLabel)b.art('ChoiceName-'+option.id,label,option.id==='porch'?sr(99,1274,267,64):sr(491,1274,277,64));
   else b.replace('ChoiceName-'+option.id,option.label,label,sr(472,1339,313,15),42);
   const sourceDescription=option.id==='porch'?'路过时，会听见清脆的铃声。':'和旧照片一起，好好收藏。';
   if(bell&&option.description.replace(/\s/g,'')===sourceDescription)b.art('Consequence-'+option.id,description,option.id==='porch'?sr(86,1348,285,105):sr(487,1348,283,105));
   else b.replace('Consequence-'+option.id,option.description,description,sr(480,1349,14,105),32);
   if(selected){v4Node(cardNode,'ChoiceSelected',0,0,dest.width,dest.height);storySubtract(p.porch,[sr(p.porch.x+21,p.porch.y+18,p.porch.width-42,p.porch.height-36)]).forEach((rim,j)=>b.art('ChoiceSelectedRim-'+i+'-'+j,sr(dest.x+(rim.x-p.porch.x)*dest.width/p.porch.width,dest.y+(rim.y-p.porch.y)*dest.height/p.porch.height,rim.width*dest.width/p.porch.width,rim.height*dest.height/p.porch.height),rim,undefined,{polygon:roundedReferencePolygon(p.porch,52)}));const tick=sr(dest.x+dest.width-81,dest.y-13,80,81);b.masked('SelectedChoiceBadge',tick,40,undefined,undefined,tick,p.tick);}
  });
  b.button('life:side-confirm',p.confirm,()=>act('life:side-confirm'),!!choice.selectedChoice);b.button('life:side-cancel',p.cancel,()=>act('life:side-cancel'),true,undefined,p.cancel,{radius:0});
  gate();return true;
 }

 if(key==='journal')return drawReferenceJournal(b,f,actions,redraw,gate);
 if(key==='map')return drawReferenceMap(b,f,actions,gate);
 return false;
}

function drawReferenceJournal(b:StorySurface,f:WorldV4HUDFrame,actions:WorldV4HUDActions,redraw:()=>void,gate:()=>void):boolean{
 const p=STORY_REFERENCE_PIXELS.journal,state=f.lifeView!,life=state.life,view=lifePanelView(b.page.parent!.parent||b.page.parent!),diary=f.diary,memory=diary?.memory||'home';
 const act=(id:string)=>{actions.tap?.();actions.action(id);};
 b.background(sr(0,0,852,1846),[p.back,p.title,p.body]);b.button('CloseLifePanel',p.back,()=>actions.panel('none'));b.art('PageHeading',p.title);
 const scroll=b.scroll(p.body,5000),s=scroll.space;
 b.background(p.body,[p.album,p.thumb0,p.thumb1,p.share,p.resume],s);
 b.art('DiaryMemoryCard',p.album,undefined,s,{radius:68});
 const memories={home:{title:'米粒有新家了',preview:'warmhouse',locked:'把米粒接进小屋，完成第一次喂食后留影。',quote:'我们一起，把这里变成家。'},bridge:{title:'木桥修好了',preview:'bridge',locked:'亲手修好木桥后，这里会留下新的纪念。',quote:'新的路，通向新的相遇。'},harvest:{title:'第一畦鲜菜',preview:'warmhouse',locked:'完成第一次鲜菜采收和分配后留影。',quote:'每一份收成，都有自己的去处。'}};
 const current=memories[memory],available=diary?.available[memory]===true;
 if(memory==='home'&&!available)b.artFrom('MemoryTitleOriginal','reference-r5-diary-empty',p.stamp,p.stamp,s);
 else if(memory!=='home'){
  // The source title is slanted. A horizontal text patch left the high/right
  // and low/left characters visible, so erase only the stamped inner face.
  const titleWindow=b.clip('MemoryTitleWindow',p.stamp,[[215,352],[625,311],[648,326],[654,361],[639,397],[222,438],[194,418],[191,392],[199,367]],s);
  b.art('MemoryTitlePaper',p.stamp,sr(775,1070,30,30),titleWindow);
  const title=b.text('MemoryTitle',available?current.title:memory==='bridge'?'木桥的纪念':'菜畦的纪念',sr(205,337,438,81),51,s,'#98621E');title.angle=7;
 }
 const realPhoto=(name:string,source:SpriteFrame,r:ReferenceRect,where=s)=>{const original=source.rect,ratio=r.width/r.height;let sw=original.width,sh=original.height;if(sw/sh>ratio)sw=sh*ratio;else sh=sw/ratio;
  const frame=new SpriteFrame();frame.texture=source.texture;frame.rect=new Rect(original.x+(original.width-sw)/2,original.y+(original.height-sh)/2,sw,sh);frame.originalSize=new Size(sw,sh);frame.offset=new Vec2(0,0);frame.packable=false;
  const n=b.node(name,r,where),sprite=n.addComponent(Sprite);sprite.sizeMode=Sprite.SizeMode.CUSTOM;sprite.spriteFrame=frame;n.once(Node.EventType.NODE_DESTROYED,()=>frame.destroy());return n;};
 // Never let the concept painting impersonate the player's captured frame.
 const photoSpace=b.clip('DiaryPhotoWindow',p.photo,[[82,486],[767,462],[786,975],[90,987]],s);
 b.artFrom('PhotoPlaceholderPaper','reference-r5-diary-empty',p.photo,p.photo,photoSpace);
 const source=diary?.photos[memory];if(source&&available)realPhoto('RealGamePhoto',source,p.photo,photoSpace);
 else{const blank=LIFE_R5_REFERENCE_PIXELS.diary;
  b.artFrom('PhotoStatusPaper','reference-r5-diary-empty',blank.status,blank.paper,photoSpace);
  b.text('PhotoStatus',!available?(memory==='home'?'完成安家后，就能留下合影':current.locked):diary?.status==='capturing'?'正在园区里留影…':'这次留影未完成，可以重新拍摄。',blank.status,31,photoSpace,INK,false);
  referencePageGate(photoSpace.parent,'reference-r5-diary-empty',{local:true});}
 for(const [name,r,points]of [
  ['TopLeft',sr(57,474,85,75),[[59,476],[124,476],[65,542]]],['TopRight',sr(716,441,77,72),[[719,447],[784,443],[790,508]]],
  ['BottomLeft',sr(62,934,82,75),[[68,939],[132,999],[67,1002]]],['BottomRight',sr(737,927,75,77),[[744,983],[804,981],[802,934]]],
 ] as const)b.masked('PhotoCorner-'+name,r,0,s,points,r,r,false);
 if(diary?.frame){const n=b.node('EquippedPhotoFrame',p.photo,s),g=n.addComponent(Graphics);g.strokeColor=v4Color(diary.frame.bodyColor);g.lineWidth=10;g.roundRect(-p.photo.width/2+4,-p.photo.height/2+4,p.photo.width-8,p.photo.height-8,10);g.stroke();}
 const bed=life.completedSteps.includes('life-06-ward'),feed=life.completedSteps.includes('life-15-feed');
 if(memory!=='home'||!bed||!feed){const facts=memory==='home'?(bed?'床位已铺好':'床位待准备')+' · '+(feed?'第一次喂食完成':'等待第一次喂食'):memory==='bridge'?(life.buildings.bridge.complete?'木桥已经连通':'等待亲手修好木桥'):'采收 '+life.crops.harvests+' 次 · 亲手决定鲜菜去处';b.replace('MemoryFacts',facts,p.facts,sr(90,1090,682,14),35,s);}
 if(memory!=='home')b.replace('MemoryQuote',current.quote,p.quote,sr(165,1176,530,13),39,s);
 const others=(['home','bridge','harvest'] as const).filter(id=>id!==memory);
 others.forEach((id,i)=>{const r=i?p.thumb1:p.thumb0;b.button('DiaryThumbnail-'+id,r,()=>act('journal:memory:'+id),true,s);const photo=sr(r.x+19,r.y+13,r.width-31,165),image=diary?.photos[id],clip=b.clip('ThumbnailWindow-'+id,photo,[[photo.x,photo.y+11],[photo.x+photo.width-10,photo.y],[photo.x+photo.width,photo.y+153],[photo.x+7,photo.y+165]],s);
  b.artFrom('ThumbnailPaper-'+id,'reference-r5-diary-empty',photo,i?LIFE_R5_REFERENCE_PIXELS.diary.thumb1:LIFE_R5_REFERENCE_PIXELS.diary.thumb0,clip);if(image&&diary?.available[id])realPhoto('RealGamePhoto-'+id,image,photo,clip);else referencePageGate(clip.parent,'reference-r5-diary-empty',{local:true});
  b.replace('ThumbnailName-'+id,memories[id].title+(diary?.available[id]?'':' · 未完成'),sr(r.x+26,r.y+181,r.width-52,45),sr(89,1425,12,45),29,s);
 });
 const sharing=diary?.status==='ready'&&available&&!!source;
 b.button(sharing?'journal:share':'journal:retry',p.share,()=>act(sharing?'journal:share':'journal:retry'),available&&diary?.status!=='capturing',s);
 if(!sharing)b.replace('PhotoActionLabel',diary?.status==='capturing'?'正在留影…':available?'重新拍摄留影':'完成安家后留影',sr(213,1537,425,84),sr(211,1537,10,84),50,s,'#FFF7DC');
 b.button('panel:none',p.resume,()=>act('panel:none'),true,s);
 // The approved album fills the first viewport. Actual written history follows
 // below it, retaining every unlocked story and the real 51-step epilogue.
 let y=p.historyTop;const tabs=[['memories','园长手记'],['stories','人物故事'],['chapters','章节回顾']] as const;
 tabs.forEach(([id,label],i)=>{const at=b.pos(sr(34+i*266,y,252,83),s);v4Button(s.parent,'JournalTabs-'+id,label,at.x,at.y,252,83,()=>{view.journalTab=id;view.journalJump=true;view.journalHistory=true;actions.tap?.();redraw();},{surface:view.journalTab===id?'green':'paper',size:33});});y+=111;
 const card=(name:string,title:string,copy:string,height=245)=>{const at=b.pos(sr(23,y,806,height),s),n=v4Plate(s.parent,name,at.x,at.y,806,height,'paper',36);v4Text(n,'Title',title,0,height/2-51,730,75,40,INK,true,1);v4Text(n,'Record',copy,0,-24,730,height-112,32,INK,false,0);y+=height+24;return n;};
 if(view.journalTab==='memories'){if(!life.journal.length)card('JournalEmpty','园长手记','从接过钥匙开始，每一步都会留在这里。',218);life.journal.slice().reverse().forEach((entry,i)=>card('Entry-'+i,'第 '+(life.journal.length-i)+' 则手记',entry,245));}
 else if(view.journalTab==='stories'){
  LIFE_SIDE_QUESTS.forEach(q=>{const saved=life.sideQuests[q.id],index=saved?.stepIndex||0,done=!!saved?.completed||index>=q.steps.length,unlocked=life.flags.includes(q.unlockFlag),step=q.steps[Math.min(index,q.steps.length-1)];const n=card('Story-'+q.id,q.title,done?step.outcome:unlocked?step.dialogue:q.description,405),record=n.getChildByName('Record')!;record.getComponent(UITransform)!.setContentSize(730,175);record.setPosition(0,18,0);v4Button(n,'life:side:'+q.id,done?'这段故事已完成':unlocked?step.verb:'继续主线后相遇',0,-137,715,86,()=>act('life:side:'+q.id),{enabled:unlocked&&!done,size:35});});
  (f.cards||[]).filter(c=>c.id.startsWith('visitor-memory-')).forEach(c=>card(c.id,c.title,[c.description,c.footnote].filter(Boolean).join('\n'),300));
 }else{
  const end=getLifeEpilogue(life);if(end.unlocked){card('StoryEpilogue',end.title,end.introduction,350);end.memories.forEach(m=>card('EndingMemory-'+m.id,m.title,m.text,325));card('StoryContinuation','园子里的明天',end.continuation,300);}
  getLifeChronicle(life).forEach(ch=>{const remembered=ch.steps.filter(x=>x.completed),height=260+remembered.length*205,n=card('ChapterReview-'+ch.id,ch.title,ch.status==='locked'?'故事还在前方':ch.summary,height),record=n.getChildByName('Record')!;record.getComponent(UITransform)!.setContentSize(730,82);record.setPosition(0,height/2-132,0);remembered.forEach((step,i)=>{const py=height/2-215-i*205;v4Text(n,'StepTitle-'+step.id,step.title,0,py,730,60,36,INK,true,0);v4Text(n,'Outcome-'+step.id,step.outcome,0,py-86,730,125,30,INK,false,0);});});
 }
 scroll.content.getComponent(UITransform)!.setContentSize(852,y-p.body.y+20);
 if(view.journalJump){scroll.controller.scrollToOffset(new Vec2(0,p.historyTop-16-p.body.y),0);view.journalJump=false;}
 gate();return true;
}

function drawReferenceMap(b:StorySurface,f:WorldV4HUDFrame,actions:WorldV4HUDActions,gate:()=>void):boolean{
 const p=STORY_REFERENCE_PIXELS.map,state=f.lifeView!,life=state.life,places=state.landmarks;
 const act=(id:string)=>{actions.tap?.();actions.action(id);};
 b.background(sr(0,0,852,1846),[p.title,p.forest,p.town,p.farm,p.clinic,p.here,p.detail]);b.art('PageHeading',p.title);b.touch('CloseLifePanel',p.title,()=>actions.panel('none'));
 const o=getLifeObjective(life),target=o&&resolveLifeTarget(life,o.step.targetId);let selected=places.find(n=>n.id===target?.id)||places.find(n=>n.id===target?.region)||places.find(n=>n.id==='camp')||places[0];
 const current=f.mapNodes?.find(n=>n.selected)?.id||places.find(n=>n.label===f.location)?.id||'camp';
 const dynamic=b.node('MapDynamicLayer',sr(0,0,852,1846));
 const s:StorySpace={parent:dynamic,dx:0,dy:0};
 const defaultLabels={forest:'风铃林地',town:'青禾小镇',orchard:'晨露农场','life-clinic':'营地巡诊点'};
 const positions:Record<string,ReferenceRect>={forest:p.forest,town:p.town,orchard:p.farm,'life-clinic':p.clinic,camp:p.here,nursery:sr(529,735,283,100),garden:sr(61,835,236,100),wetland:sr(493,1121,278,100)};
 const labelBoxes:Record<string,ReferenceRect>={forest:sr(365,334,139,39),town:sr(655,284,138,40),orchard:sr(119,524,153,45),'life-clinic':sr(612,548,204,48)};
 const blankBoxes:Record<string,ReferenceRect>={forest:sr(364,334,2,39),town:sr(643,284,2,40),orchard:sr(116,524,2,45),'life-clinic':sr(613,548,1,48)};
 const clear=()=>{for(const n of [...dynamic.children]){n.removeFromParent();n.destroy();}};
 const draw=()=>{
  clear();
  for(const id of ['forest','town','orchard','life-clinic']){
   const place=places.find(n=>n.id===id);if(!place)continue;const r=positions[id],n=b.button('MapPin-'+id,r,()=>{selected=place;actions.tap?.();draw();},true,s,r,{polygon:MAP_PIN_EDGES[id as keyof typeof MAP_PIN_EDGES]});
   const sampleDiscovered=id==='orchard'||id==='life-clinic',sameLabel=place.label===defaultLabels[id as keyof typeof defaultLabels];
   if(place.discovered!==sampleDiscovered||!sameLabel){
    b.replace('LandmarkLabel-'+id,place.label,labelBoxes[id],blankBoxes[id],31,s,id==='life-clinic'?'#FFF8DC':place.discovered?INK:'#73756E');
    const markerRect=id==='life-clinic'?sr(537,544,60,60):id==='forest'?sr(306,325,52,52):id==='town'?sr(605,283,36,42):sr(59,522,45,45);
    const marker=b.node('LandmarkState-'+id,markerRect,s),g=marker.addComponent(Graphics);g.fillColor=v4Color(place.discovered?'#4C8A28':'#797D74');g.circle(0,0,markerRect.width/2);g.fill();v4Icon(marker,place.discovered?'map':'lock',0,0,markerRect.width*.70,'#FFF8DC');
   }
   if(selected.id===id){const border=b.node('MapSelected-'+id,sr(r.x+4,r.y+4,r.width-8,id==='life-clinic'?73:60),s),g=border.addComponent(Graphics),w=r.width-8,h=id==='life-clinic'?73:60;g.strokeColor=v4Color('#F9DB68');g.lineWidth=5;g.roundRect(-w/2,-h/2,w,h,h/2);g.stroke();}
  }
  // The original camp rectangle stays covered at its own source position.
  // Away from camp, only its lettering changes; moving this whole tile would
  // leave a dark rectangular hole and move the painted scenery with the tag.
  b.button('MapPin-camp',p.here,()=>{selected=places.find(n=>n.id==='camp')||selected;actions.tap?.();draw();},true,s,p.here,{polygon:MAP_PIN_EDGES.camp});
  if(current!=='camp'){
   // This narrow sample is blank paper between the pin icon and its lettering,
   // at the same vertical rows. The orange rim, pointer and scenery stay intact.
   b.replace('CampLandmarkLabel','归园营地',sr(414,972,119,33),sr(410,972,3,33),30,s);
   const currentPlace=places.find(n=>n.id===current),currentRect=positions[current];
   if(currentPlace&&currentRect)b.button('MapPin-current',currentRect,()=>{selected=currentPlace;actions.tap?.();draw();},true,s,p.here,{polygon:MAP_PIN_EDGES.camp});
  }
  b.art('SelectedDestination',p.detail,undefined,s,{radius:72});
  const service=selected.id.startsWith('life-'),region=service?resolveLifeTarget(life,selected.id)?.region:selected.id;
  const npc=state.visits.find(n=>service?n.targetId===selected.id:resolveLifeTarget(life,n.targetId)?.region===region);
  if(npc?.id!=='lin'){b.art('MapPortraitPaper',p.portrait,sr(799,1441,19,107),s);if(npc){const at=b.pos(p.portrait,s);lifePortraitWindow(s.parent,npc.id,at.x,at.y,p.portrait.width,p.portrait.height);}else{const at=b.pos(p.portrait,s);v4Icon(s.parent,'map',at.x,at.y,134);}}
  if(selected.label!=='营地巡诊点')b.replace('DestinationName',selected.label,p.name,sr(284,1534,340,16),52,s);
  if(!selected.discovered)b.replace('DiscoveryStatus','尚未发现',sr(656,1381,129,46),sr(669,1381,2,46),33,s,'#FFF8DE');
  const regionLabel=region==='camp'?'归园营地':region==='forest'?'风铃林地':LIFE_REGIONS.find(r=>r.id===region)?.name||'园区';
  const copy=selected.available?(service?'当前服务点：'+regionLabel:npc?npc.name+'正在这里':'沿着园区道路，看看这个地方'):selected.reason||'先亲自发现这个地标。';
  if(copy!=='林医生正在这里')b.replace('DestinationDetail',copy,p.copy,sr(284,1534,340,16),34,s);
  b.button('MapFastTravel',p.travel,()=>{if(selected.available)act('life:travel:'+selected.id);},selected.available,s);
  if(!selected.available)b.replace('FastTravelState',selected.discovered?'暂不可直达':'先发现这里',sr(102,1581,332,78),sr(93,1581,3,78),45,s,'#FFF8DE');
  b.button('MapWalk',p.walk,()=>act('life:walk:'+selected.id),true,s);
  // The first illustration has four regions, while gameplay contains seven.
  // Keep their original positions and put additional destinations in a labelled
  // drawer; no unmarked hotspot is required to reach the remaining services.
  const more=b.node('OpenAllLandmarks',sr(275,1785,302,54),s);v4Text(more,'Label','全部地标',0,0,290,50,30,INK,true,1);storyBind(more,showDestinations);
 };
 const showDestinations=()=>{
  const overlay=b.node('AllLandmarksOverlay',sr(8,248,836,1495));overlay.addComponent(BlockInputEvents);const g=overlay.addComponent(Graphics);g.fillColor=v4Color('#FFF1CD',253);g.roundRect(-418,-747.5,836,1495,43);g.fill();
  v4Text(overlay,'AllLandmarksTitle','园区地标',0,677,740,79,49,INK,true,1);
  const vp=v4Node(overlay,'AllLandmarksScroll',0,-12,770,1190);vp.addComponent(Mask);vp.addComponent(BlockInputEvents);const sv=vp.addComponent(ScrollView);sv.horizontal=false;sv.vertical=true;sv.elastic=false;const content=v4Node(vp,'AllLandmarkItems',0,595,770,places.length*133);content.getComponent(UITransform)!.setAnchorPoint(.5,1);sv.content=content;
  places.forEach((place,i)=>v4Button(content,'SelectDestination-'+place.id,place.label+(place.discovered?'':' · 未发现'),0,-65-i*133,750,112,()=>{selected=place;overlay.removeFromParent();overlay.destroy();actions.tap?.();draw();},{surface:selected.id===place.id?'green':'paper',size:35}));
  v4Button(overlay,'CloseAllLandmarks','返回地图',0,-680,730,90,()=>{overlay.removeFromParent();overlay.destroy();},{surface:'green',size:37});
 };
 draw();gate();return true;
}

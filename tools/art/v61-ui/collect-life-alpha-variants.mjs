#!/usr/bin/env node
/** Collect production alpha requests reached by life UI state changes.
 * No pixels, gameplay screenshots or replacement UI are synthesized.
 *
 * node game/tools/art/v61-ui/collect-life-alpha-variants.mjs --out /tmp/life-alpha.json
 * Add --base /path/alpha-requests.json to emit only keys absent from that run.
 * Add --check-catalog to fail if any reached production state needs an
 * unregistered alpha texture and would fall back to a hard stencil.
 * Main-story snapshots are derived through reduceLife; tab/selection variants
 * use actual production Button handlers. Nothing writes a player save.
 */
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {fixture,find,flush} from '../../../tests/ui/v61-native-fixture.mjs';

const args=process.argv.slice(2),option=name=>{const i=args.indexOf(name);return i<0?undefined:args[i+1];};
if(!option('--out'))throw Error('Pass --out /absolute/path/life-alpha.json');
for(const arg of args.filter(x=>x.startsWith('--')))if(!['--out','--base','--check-catalog'].includes(arg))throw Error('Unknown option '+arg);
const out=resolve(option('--out')),baseline=option('--base')?JSON.parse(readFileSync(resolve(option('--base')),'utf8')):undefined;
if(baseline&&(baseline.version!==1||!Array.isArray(baseline.requests)))throw Error('Unsupported baseline request file');
const known=new Set((baseline?.requests||[]).map(r=>r.key));
process.chdir(resolve(dirname(fileURLToPath(import.meta.url)),'../../..'));

const h=fixture({width:390,height:844,safeTop:47,safeBottom:34,capsule:87}),coverage=[],leases=[];
const alpha=h.use('ui/ReferenceAlphaAssets.ts');alpha.captureReferenceAlpha(true);
const core=h.use('world/life/LifeCore.ts'),content=h.use('world/life/LifeContent.ts'),services=h.use('world/life/LifeServicePoints.ts');
const {LifeSession}=h.use('world/life/LifeSession.ts'),{lifeDiaryPhotoAvailable}=h.use('world/life/LifeDiaryPhotoStage.ts');
const builders=[
 h.use('world/life/LifeReferenceSettings.ts').buildLifeReferenceSettings,
 h.use('world/life/LifeReferenceCorePanels.ts').buildLifeReferenceCorePanel,
 h.use('world/life/LifeReferencePanels.ts').buildLifeReferencePanel,
 h.use('world/life/LifeReferenceStoryPanels.ts').buildLifeReferenceStoryPanel,
];
const base={mode:'home',activity:'life',location:'归园营地',panel:'none',coins:180,parts:30,progress:'',taskTitle:'',taskDescription:'',taskProgress:'',soundOn:true,musicOn:true,storyHints:true,quality:'auto',homeAvailable:true,saveReady:true};
async function profile(name,fn){const before=alpha.referenceAlphaRequests().length;await fn();await flush();coverage.push({name,newShapes:alpha.referenceAlphaRequests().length-before});}
function perform(state,action,target){
 const point=services.resolveLifeTarget(state.life,target);if(!point)throw Error('Unknown life target '+target);
 const result=core.reduceLife(state.life,action,{position:point.position},state);
 if(!result.ok)throw Error('Rejected rule preparation '+JSON.stringify(action)+': '+result.message);
 return{...state,life:result.life,coins:result.coins,parts:result.parts};
}
function timeline(){
 let state={life:core.createLifeState(),coins:180,parts:30,activity:'life',cameraLocked:false};
 const snapshots=[];
 for(let guard=0;guard<60;guard++){
  const objective=core.getLifeObjective(state.life);if(!objective){snapshots.push({step:'complete',state});return snapshots;}
  const step=objective.step;snapshots.push({step:step.id,state});
  if(step.id==='life-03-diagnose')for(const cue of ['cold','dry','quiet'])state=perform(state,{type:'inspect',cue},'life-clinic');
  if(step.id==='life-09-observe'){
   state=perform(state,{type:'tutorial',event:'shuttle'},'life-ward');
   for(let i=0;i<2;i++)state=perform(state,{type:'tutorial',event:'clear-ground'},'life-warmhouse');
   state=perform(state,{type:'tutorial',event:'preview-house'},'life-warmhouse');
  }
  if(step.id==='life-34-harvest'){
   for(let i=0;i<2;i++)state=perform(state,{type:'first-harvest',kind:'pick'},'life-garden');
   for(const [bundle,destination]of [[0,'bowl'],[1,'seedbed']])state=perform(state,{type:'first-harvest',kind:'place',bundle,destination},'life-garden');
   state=perform(state,{type:'first-harvest',kind:'confirm'},'life-garden');continue;
  }
  state=perform(state,{type:'step',stepId:step.id,...(step.choices?{choice:step.choices[0].id}:{})},step.targetId);
 }
 throw Error('Main-story traversal did not finish');
}

/** One presentation owner per sample prevents retained tabs from changing the
 * next case. Internal redraws keep this owner and exercise actual callbacks. */
function mount(input,panel,preferences={}){
 const owner=h.page(),page=new h.cc.Node('LifeAlphaVariant');owner.addChild(page);page.addComponent(h.cc.UITransform).setContentSize(360,640);
 let state=input,selectedPanel=panel,prefs={...preferences},memory='home',current,closed=false;
 const view={distanceToTarget:()=>0,previewLifeHouse(){}};
 const session=new LifeSession({state:()=>state,view:()=>view,panel:()=>selectedPanel,open:value=>{selectedPanel=value;}});
 function makeFrame(){return session.frame({...base,...prefs,coins:state.coins,parts:state.parts,panel:selectedPanel,
  ...(selectedPanel==='journal'?{diary:{memory,status:lifeDiaryPhotoAvailable(state.life,memory)?'failed':'locked',revision:1,photos:{},available:Object.fromEntries(['home','bridge','harvest'].map(id=>[id,lifeDiaryPhotoAvailable(state.life,id)]))}}:{})});}
 function render(){
  if(closed)throw Error('Variant owner is already disposed');
  for(const child of [...page.children]){child.removeFromParent();child.destroy();}
  current=makeFrame();if(!builders.some(build=>build(page,current,actions)))throw Error('No production life panel '+selectedPanel);
 }
 const actions={action(id){
  if(/^life:(item|animal|house-preview|house-rotate|side-preview|side-cancel)(:|$)/.test(id)){session.card(id);render();return;}
  if(id==='settings.music')prefs.musicOn=prefs.musicOn===false;
  else if(id==='settings.sound')prefs.soundOn=prefs.soundOn===false;
  else if(id==='settings.storyHints')prefs.storyHints=prefs.storyHints===false;
  else if(id==='camera.lock')state={...state,cameraLocked:state.cameraLocked===false};
  else if(id.startsWith('settings.quality:'))prefs.quality=id.split(':')[1];
  else if(id.startsWith('journal:memory:'))memory=id.split(':')[2];
  else if(id.startsWith('panel:'))selectedPanel=id.slice(6);
  else throw Error('Collector must not dispatch gameplay mutation '+id);
  render();
 },panel(value){selectedPanel=value;render();}};
 render();
 return{page,session,get frame(){return current;},render,
  async click(name){const node=find(page,name);if(!node)throw Error('Missing variant control '+name);if(node.getComponent(h.cc.Button)?.interactable===false)throw Error('Disabled variant control '+name);node.emit(h.cc.Button.EventType.CLICK);await flush();},
  dispose(){if(closed)return;closed=true;owner.removeFromParent();owner.destroy();}};
}
async function withPanel(state,panel,fn,preferences){const run=mount(state,panel,preferences);try{await fn?.(run);await flush();}finally{run.dispose();}}

try{
 await h.ready();
 const ui=h.use('ui/UIV61Assets.ts'),names=Object.keys(ui.V61_ART_SIZES).filter(name=>name.startsWith('reference-')||name==='bell-porch-unselected');
 leases.push(...names.map(name=>ui.retainUIV61Art(name)));await Promise.all(names.map(name=>ui.preloadUIV61Art(name)));await flush();
 const snapshots=timeline(),initial=snapshots[0].state,finished=snapshots.at(-1).state,at=id=>{const found=snapshots.find(s=>s.step===id);if(!found)throw Error('Missing main-story sample '+id);return found.state;};

 await profile('settings: on/off switches, every camera and quality selection',async()=>{
  await withPanel(finished,'settings',async r=>{
   for(const key of ['musicOn','soundOn','storyHints'])await r.click('Setting-'+key);
   for(const key of ['musicOn','soundOn','storyHints'])await r.click('Setting-'+key);
   for(const id of ['smooth','fine','auto'])await r.click('Quality-'+id);
   await r.click('CameraMode-0');await r.click('CameraMode-1');
  });
  await withPanel(finished,'settings',undefined,{saveReady:false,homeAvailable:false});
 });
 await profile('floating paper interiors: harvest action corners and save-retry corners',async()=>{
  await withPanel(at('life-34-harvest'),'harvest');
  const page=h.page();
  try{
   h.use('world/life/LifeReferenceSettings.ts').buildLifeReferenceSaveError(page,{...base,error:{message:'本次进度暂留在游戏中。',retry:{id:'storage.retry',label:'重试保存'},stay:{id:'storage.stay',label:'继续留在游戏中'}}},{action(){},panel(){}});
   await flush();
  }finally{page.removeFromParent();page.destroy();}
 });
 await profile('world chrome: both camera boards, hidden hints and camera reset',async()=>{
  const {buildLifeReferenceChrome}=h.use('world/life/LifeReferenceChrome.ts');
  for(const cameraLocked of [false,true])for(const storyHints of [false,true]){
   const page=h.page(),f={...base,cameraLocked,storyHints,cameraOffset:{x:1,z:1},primary:{id:'life:primary',label:'继续园务'}};
   try{buildLifeReferenceChrome(page,()=>f,{action(){},panel(){}}).sync();await flush();}finally{page.removeFromParent();page.destroy();}
  }
 });
 await profile('main story: every objective step, care status, dialogue source and construction row count',async()=>{
  // The current objective and care discs change their source crop as the
  // story advances. Capturing only the first and last task pages missed real
  // intermediate PNG shapes and silently fell back to a hard native stencil.
  for(const snapshot of snapshots){
   await withPanel(snapshot.state,'life');await withPanel(snapshot.state,'animal');
   await withPanel(snapshot.state,'dialogue');await withPanel(snapshot.state,'homestead');
  }
 });
 await profile('tasks: main, side and daily views before and after the ending',async()=>{
  for(const state of [initial,finished])await withPanel(state,'life',async r=>{for(const id of ['side','today','main'])await r.click('TaskTabs-'+id);});
 });
 await profile('companions: three residents, team and relations; neutral Zhou rim',async()=>{
  for(const state of [initial,finished])await withPanel(state,'care',async r=>{
   for(const id of ['rabbit','monkey','penguin'])await r.click('Animal-'+id);
   for(const tab of ['team','relations','animals'])await r.click('PartnerTabs-'+tab);
  });
  await withPanel(finished,'npcs',async r=>{for(const id of ['lin','liang','tang','lan','he','zhou'])await r.click('NPC-'+id);});
 });
 await profile('inventory: real owned goods across main progression, every filter',async()=>{
  for(const snapshot of snapshots){
   await withPanel(snapshot.state,'inventory',async r=>{
    for(const tab of ['food','material','memory','all'])await r.click('InventoryTabs-'+tab);
    const ids=content.LIFE_ITEMS.filter(item=>(snapshot.state.life.inventory[item.id]||0)>0).map(item=>item.id);
    // Selecting an item does not consume it; the actual session presentation
    // handler chooses the relevant detail and preserves the inventory.
    for(let index=0;index<ids.length;index++)await r.click('Slot-'+index);
   });
  }
 });
 await profile('pharmacy: each offered item and its description overlay',async()=>{
  await withPanel(at('life-04-buy-medicine'),'shop',async r=>{
   for(const item of content.LIFE_ITEMS.filter(item=>item.price>0))await r.click('ShopSelect-'+item.id);
   await r.click('ShopItemInformation');await r.click('CloseShopItemInformation');
  });
 });
 await profile('placement: both orientations including the unselected left capsule',async()=>{
  await withPanel(at('life-11-floor'),'placement',async r=>{await r.click('life:house-preview:near-care');await r.click('life:house-preview:sheltered');});
 });
 await profile('journal: memory views, every archive tab, chapter details and epilogue memories',async()=>{
  for(const state of [initial,at('life-16-scout'),finished])await withPanel(state,'journal',async r=>{
   for(const id of ['bridge','harvest','home'])await r.click('DiaryThumbnail-'+id);
   await r.click('JournalTabs-chapters');
   for(const chapter of content.LIFE_CHAPTERS){await r.click('ChapterReview-'+chapter.id);await r.click('ChapterReview-'+chapter.id);}
   if(find(r.page,'StoryEpilogue')){await r.click('StoryEpilogue');await r.click('StoryEpilogue');}
   await r.click('JournalTabs-stories');await r.click('JournalTabs-memories');
  });
 });
 await profile('choice cards: both selections for every authored side-story choice',async()=>{
  let state=finished;
  for(const quest of content.LIFE_SIDE_QUESTS){
   for(const step of quest.steps){
    if(step.choices?.length)await withPanel(state,'journal',async r=>{
     r.session.card('life:side:'+quest.id);r.render();
     for(const choice of step.choices)await r.click('ChoicePreview-'+choice.id);
    });
    state=perform(state,{type:'side',questId:quest.id,...(step.choices?{choice:step.choices[0].id}:{})},step.targetId);
   }
  }
 });
 await profile('business and map: both policies and each discovered destination',async()=>{
  await withPanel(finished,'business');
  const guided=perform(finished,{type:'policy',choice:'guided'},'life-gate');await withPanel(guided,'business');
  await withPanel(finished,'map',async r=>{
   for(const id of ['forest','town','orchard','life-clinic','camp'])await r.click('MapPin-'+id);
   for(const place of services.getLifeLandmarks(finished.life)){await r.click('OpenAllLandmarks');await r.click('SelectDestination-'+place.id);}
  });
  // Production sets the selected map node to the player's current region.
  // Moving the current-location pin needs its genuinely transparent variant,
  // not the same-position backing used while the player remains in camp.
  for(const id of ['camp','forest','town','orchard','nursery','garden','wetland'])
   await withPanel(finished,'map',undefined,{mapNodes:[{id,selected:true}]});
 });
 const all=alpha.referenceAlphaRequests(),requests=all.filter(request=>!known.has(request.key)).sort((a,b)=>a.key.localeCompare(b.key));
 const catalog=h.use('ui/ReferenceAlphaCatalog.ts').REFERENCE_ALPHA_CATALOG;
 const missing=all.filter(request=>!catalog.entries[request.key]);
 const catalogCheck={checked:args.includes('--check-catalog'),reached:all.length,missing:missing.map(request=>({key:request.key,board:request.board,rect:request.rect}))};
 mkdirSync(dirname(out),{recursive:true});writeFileSync(out,JSON.stringify({version:1,requests,catalogCheck,coverage,mainStorySnapshots:snapshots.length},null,2)+'\n');
 console.log(JSON.stringify({output:out,mainStorySnapshots:snapshots.length,collected:all.length,baselineKeys:known.size,emitted:requests.length,catalogCheck,coverage}));
 if(catalogCheck.checked&&missing.length)throw Error('Production UI states lack transparent PNGs: '+missing.map(request=>request.key).join(', '));
}finally{
 h.canvas.destroy();for(const release of leases)release();await flush();
}

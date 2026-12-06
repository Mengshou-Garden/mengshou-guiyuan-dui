import {BlockInputEvents,Button,Color,Graphics,Label,Node,UIOpacity,UITransform} from 'cc';
import {ReferenceUI,refRect as r} from '../../ui/ReferenceUI';
import {referencePageGate,type ReferenceRect} from '../../ui/UIReferenceAtlas';
import {uiV61ArtReady} from '../../ui/UIV61Assets';
import {viewportFor} from '../../ui/Responsive';
import type {WorldV4HUDFrame,WorldV4HUDActions,WorldV4Action} from '../v4/WorldV4HUD';

/** Source pixels from approved 03/04/05/32/33. Only the UI is sampled;
 * the keeper, animals, buildings and paths remain the live 3D scene. */
export const LIFE_CHROME_PIXELS={
    world:{header:r(4,107,822,91),location:r(42,122,213,58),coins:r(391,128,80,52),parts:r(606,128,63,52),settings:r(716,112,89,82),
        task:r(14,205,804,87),taskText:r(121,222,571,56),taskToggle:r(718,212,83,73),
        camera:r(690,308,129,96),reset:r(690,414,129,93),primary:r(206,1540,420,111),primaryText:r(281,1557,271,78),
        dock:r(17,1698,797,153),tabs:[r(38,1706,180,139),r(222,1706,190,139),r(416,1706,192,139),r(612,1706,181,139)]},
    tutorial:{location:r(36,50,253,68),task:r(37,164,756,113),taskText:r(138,195,551,61),
        portrait:r(34,1370,202,218),name:r(73,1562,132,56),speech:r(240,1424,557,134),prompt:r(295,1445,467,92),
        skip:r(643,1595,131,46),primary:r(158,1675,515,126),primaryText:r(286,1705,258,70)},
    folded:{handle:r(782,773,48,151)},
    local:{primary:r(248,1542,289,94),text:r(299,1557,205,65),close:r(521,1559,59,60)},
} as const;

type Read=()=>WorldV4HUDFrame|undefined;
const short=(value:string,limit:number)=>Array.from(value).length>limit?Array.from(value).slice(0,limit-1).join('')+'…':value;
export interface LifeReferenceChromeBinding{sync():void;}
function dispatch(actions:WorldV4HUDActions,fn:()=>void):void{actions.tap?.();fn();}
function liveText(ui:ReferenceUI,name:string,read:()=>string,box:ReferenceRect,sample:ReferenceRect,original:string,size:number,color='#214E25',align:0|1|2=1):()=>void{
    const patch=ui.art(name+'-Blank',sample,box),label=ui.text(name,read(),box,size,color,true,align);
    return()=>{const value=read(),changed=value!==original||!uiV61ArtReady(ui.board);patch.active=changed;label.node.active=changed;label.string=value;};
}
function action(ui:ReferenceUI,name:string,box:ReferenceRect,read:()=>WorldV4Action|undefined,actions:WorldV4HUDActions,round:number):{node:Node;sync:()=>void}{
    const node=ui.masked(name,box,round),button=ui.tap(node,()=>{const a=read();if(a&&a.enabled!==false)dispatch(actions,()=>actions.action(a.id));}),opacity=node.addComponent(UIOpacity);
    return{node,sync:()=>{const a=read(),enabled=!!a&&a.enabled!==false;button.interactable=enabled;opacity.opacity=enabled?255:145;}};
}
function nest(child:Node,parent:Node):void{const p={...child.position};child.removeFromParent();parent.addChild(child);child.setPosition(p.x-parent.position.x,p.y-parent.position.y,0);}

export function buildLifeReferenceChrome(parent:Node,read:Read,actions:WorldV4HUDActions):LifeReferenceChromeBinding{
    const tutorial=!!read()?.tutorial,ui=new ReferenceUI(parent,tutorial?'reference-03':read()?.cameraLocked===false?'reference-04':'reference-33','LifeReferenceChrome');
    const updates:(()=>void)[]=[],call=(id:string)=>dispatch(actions,()=>actions.action(id)),panel=(name:Parameters<WorldV4HUDActions['panel']>[0])=>dispatch(actions,()=>actions.panel(name));
    const current=()=>read()?.contextAction||read()?.primary;
    const fitTopControls=(firstPixel:number)=>{
        const offset=Math.min(0,viewportFor(ui.root).safeTop-ui.layout.y(firstPixel));
        if(offset===0)return;
        // Move the entire top group together, including its separate touch areas.
        for(const child of ui.root.children){
            const {x,y,z}=child.position;
            child.setPosition(x,y+offset,z);
        }
    };
    if(tutorial){
        const p=LIFE_CHROME_PIXELS.tutorial;
        const location=ui.masked('Header',p.location,34);ui.tap(location,()=>panel('map'));
        updates.push(liveText(ui,'LocationName',()=>read()?.location||'归园营地',r(114,65,152,40),r(108,65,7,40),'归园营地',39));
        const task=ui.masked('CurrentTask',p.task,57);ui.tap(task,()=>panel('life'));
        updates.push(liveText(ui,'CurrentStep',()=>read()?.taskDescription||read()?.taskTitle||'',p.taskText,r(684,195,36,61),'走近米粒，看看它需要什么',43));
        fitTopControls(p.location.y);
        // Portrait circle and name plaque are independent UI pieces. No part of
        // the original path or keeper is used as a replacement world layer.
        ui.masked('TutorialSpeaker',p.portrait,100);
        ui.masked('TutorialSpeakerName',p.name,28);
        updates.push(liveText(ui,'TutorialName',()=>read()?.tutorial?.speaker||'周伯',r(98,1571,83,38),r(83,1573,11,34),'周伯',36));
        ui.masked('TutorialSpeech',p.speech,0,p.speech,[[241,1504],[258,1491],[260,1470],[268,1450],[286,1436],[311,1428],[741,1428],[766,1435],[785,1451],[793,1477],[793,1505],[785,1527],[767,1545],[741,1553],[310,1553],[283,1547],[268,1531],[262,1518]]);
        updates.push(liveText(ui,'TutorialPrompt',()=>read()?.tutorial?.prompt||'',p.prompt,r(284,1460,12,60),'点一下地面，就能走过去',38));
        const skip=ui.node('SkipTutorialHints',p.skip);ui.tap(skip,()=>call('life:skip-hints'));
        ui.text('SkipTutorialLabel','跳过引导',p.skip,36);
        const underline=ui.node('SkipTutorialUnderline',r(646,1634,125,2)),g=underline.addComponent(Graphics),s=ui.layout.scale;g.fillColor=new Color().fromHEX('#214E25');g.rect(-62.5*s,-s,125*s,2*s);g.fill();
        const primary=action(ui,'PrimaryAction',p.primary,current,actions,63);updates.push(primary.sync);
        updates.push(liveText(ui,'PrimaryActionLabel',()=>current()?.label||'',p.primaryText,r(196,1705,80,70),'靠近米粒',60,'#FFF6DC'));
    }else{
        const p=LIFE_CHROME_PIXELS.world;
        const header=ui.masked('Header',p.header,49);header.addComponent(BlockInputEvents);
        const location=ui.node('Location',r(20,112,251,81));ui.tap(location,()=>panel('map'));
        ui.tap(ui.node('Settings',p.settings),()=>panel('settings'));
        updates.push(liveText(ui,'LocationName',()=>read()?.location||'归园营地',p.location,r(251,131,19,49),'归园营地',49));
        updates.push(liveText(ui,'CoinsValue',()=>String(read()?.coins??0),p.coins,r(475,128,13,52),'180',43));
        updates.push(liveText(ui,'PartsValue',()=>String(read()?.parts??0),p.parts,r(671,128,14,52),'30',43));
        if(read()?.storyHints===true){
            const task=ui.masked('CurrentTask',p.task,46);ui.tap(task,()=>panel('life'));
            updates.push(liveText(ui,'CurrentStep',()=>short(read()?.taskDescription||read()?.taskTitle||'',14),p.taskText,r(634,222,47,56),'给照护棚更换清洁垫料',39,'#214E25',0));
            ui.root.getChildByName('CurrentStep')!.getComponent(Label)!.enableWrapText=false;
            ui.tap(ui.node('TaskCollapse',p.taskToggle),()=>call('settings.storyHints'));
        }else{
            // The source paw button is the compact return to the hidden hint.
            const restore=ui.masked('StoryHintToggle',r(40,214,64,65),32);ui.tap(restore,()=>call('settings.storyHints'));
        }
        ui.tap(ui.masked('CameraLock',p.camera,34),()=>call('camera.lock'));
        if(read()?.cameraOffset)ui.tap(ui.masked('CameraReset',p.reset,34),()=>call('camera.reset'));
        fitTopControls(p.header.y);
        const dock=ui.masked('LifeDock',p.dock,76);dock.addComponent(BlockInputEvents);
        const panels=['life','care','homestead','inventory'] as const;
        p.tabs.forEach((box,i)=>ui.tap(ui.node('Dock-'+panels[i],box),()=>panel(panels[i])));
        const primary=action(ui,'PrimaryAction',p.primary,current,actions,56);updates.push(primary.sync);
        updates.push(liveText(ui,'PrimaryActionLabel',()=>current()?.label||'',p.primaryText,r(251,1567,20,56),'更换垫料',58,'#FFF6DC'));
    }
    // Native feedback is shown only when the controller has actual feedback.
    const noticeBox=tutorial?r(50,1246,730,96):r(54,1411,722,89),notice=ui.paint('WorldNotice',noticeBox,'#214E25',27);
    const noticeLabel=ui.text('WorldNoticeMessage','',r(noticeBox.x+22,noticeBox.y+12,noticeBox.width-44,noticeBox.height-24),30,'#FFF6DC',false);
    updates.push(()=>{notice.active=noticeLabel.node.active=!!read()?.notice;noticeLabel.string=read()?.notice||'';});
    ui.gate();return{sync:()=>updates.forEach(fn=>fn())};
}

export function buildLifeReferenceFold(parent:Node,read:Read,actions:WorldV4HUDActions):LifeReferenceChromeBinding&{node:Node}{
    const folded=new ReferenceUI(parent,'reference-05','FoldReference'),open=new ReferenceUI(parent,'reference-04','OpenFoldReference'),p=LIFE_CHROME_PIXELS.folded.handle;
    const handle=folded.node('HudFoldToggle',p);folded.tap(handle,()=>dispatch(actions,()=>actions.action('hud.toggle')));
    const hit=handle.getComponent(UITransform)!,width=Math.max(44,p.width*folded.layout.scale),height=Math.max(44,p.height*folded.layout.scale);
    hit.setContentSize(width,height);hit.setAnchorPoint(1-p.width*folded.layout.scale/(2*width),.5);
    const closedArt=folded.masked('FoldClosed',p,0,p,[[830,775],[817,778],[802,788],[790,808],[784,838],[784,866],[791,895],[808,914],[830,924]]);
    const openedArt=open.masked('FoldOpen',r(788,774,42,140),0,r(788,774,42,140),[[830,776],[817,779],[802,790],[793,810],[790,840],[791,867],[800,892],[815,907],[830,914]]);
    nest(closedArt,handle);nest(openedArt,handle);
    // A native chevron keeps this essential action discoverable while its
    // independent page texture is still arriving.
    const fallback=folded.text('FoldFallback','‹',p,64,'#FFF6DC');nest(fallback.node,handle);
    return{node:handle,sync(){const collapsed=read()?.hudCollapsed===true;closedArt.active=collapsed;openedArt.active=!collapsed;fallback.node.active=!uiV61ArtReady(collapsed?'reference-05':'reference-04');}};
}

export function buildLifeReferenceLocal(parent:Node,read:Read,actions:WorldV4HUDActions,dismiss:()=>void):LifeReferenceChromeBinding{
    const ui=new ReferenceUI(parent,'reference-32','LocalReference'),p=LIFE_CHROME_PIXELS.local;
    const primary=action(ui,'LocalInteraction',p.primary,()=>read()?.contextAction,actions,47);
    const update=liveText(ui,'LocalInteractionLabel',()=>read()?.contextAction?.label||'',p.text,r(266,1565,27,49),'更换垫料',48,'#FFF6DC');
    const close=ui.masked('LocalInteractionDismiss',p.close,30);ui.tap(close,()=>dispatch(actions,dismiss));
    referencePageGate(primary.node,'reference-32',{local:true});
    return{sync(){primary.sync();update();}};
}

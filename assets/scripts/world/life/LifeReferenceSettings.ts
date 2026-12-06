import {BlockInputEvents,Color,Graphics,Node,UITransform} from 'cc';
import {ReferenceUI,refRect as R,subtractReferenceRects} from '../../ui/ReferenceUI';
import {roundedReferencePolygon} from '../../ui/ReferenceAlphaSpec';
import {viewportFor} from '../../ui/Responsive';
import {uiV61Art} from '../../ui/UIV61Assets';
import type {ReferenceRect} from '../../ui/UIReferenceAtlas';
import type {WorldV4HUDFrame,WorldV4HUDActions} from '../v4/WorldV4HUD';

const INK='#174819';
export const LIFE_SETTINGS_REFERENCE_PIXELS={
    settings:{width:852,height:1846,back:R(37,49,96,92),heading:R(245,74,363,132),
        sheet:R(9,430,834,724),switches:[R(614,484,163,79),R(614,610,163,79),R(614,734,163,79)],
        camera:R(354,859,449,99),cameraOptions:[R(354,859,233,99),R(587,859,216,99)],
        quality:R(326,1001,477,100),qualityOptions:[R(326,1001,174,100),R(500,1001,147,100),R(647,1001,156,100)],
        status:R(9,1174,834,240),saveIcon:R(65,1217,189,166),saveTitle:R(307,1216,483,67),saveScope:R(305,1303,485,65),
        resume:R(41,1447,767,139),home:R(92,1607,666,125)},
    saveError:{width:830,height:1894,card:R(61,611,707,829),icon:R(240,648,337,218),
        title:R(138,884,566,80),rule:R(178,972,475,47),message:R(151,1031,535,98),
        retry:R(165,1170,501,132),stay:R(276,1323,278,60),
        flowers:[R(66,588,152,99),R(670,613,98,88)]},
} as const;

function moveInto(child:Node,parent:Node):void{
    const p=child.worldPosition,at=parent.worldPosition,s=parent.worldScale,x=(p.x-at.x)/s.x,y=(p.y-at.y)/s.y,z=(p.z-at.z)/s.z;
    child.removeFromParent();parent.addChild(child);child.setPosition(x,y,z);
}
function pageShield(u:ReferenceUI,name:string,dim=false):void{
    const v=viewportFor(u.root),n=new Node(name);n.layer=u.root.layer;u.root.addChild(n);
    n.setPosition((v.left+v.right)/2,(v.top+v.bottom)/2,0);n.addComponent(UITransform).setContentSize(v.width,v.height);n.addComponent(BlockInputEvents);
    if(dim){const g=n.addComponent(Graphics);g.fillColor=new Color(13,27,10,155);g.rect(-v.width/2,-v.height/2,v.width,v.height);g.fill();}
}
function quietRail(u:ReferenceUI,name:string,r:ReferenceRect,cuts:readonly number[]):void{
    // Preserve the source's bevel, gold line and soft shadow. Clear only the
    // writable face instead of covering the entire rail and redrawing its rim.
    u.art(name+'PaperCorners',r);
    const inner=R(r.x+8,r.y+8,r.width-16,r.height-16);
    u.masked(name+'Paper',R(594,870,20,76),r.height/2-8,inner);
    const n=u.node(name+'Border',r),g=n.addComponent(Graphics),s=u.layout.scale;
    g.lineWidth=1.1*s;g.strokeColor=new Color().fromHEX('#DCBA78');
    for(const x of cuts){g.moveTo((x-r.x-r.width/2)*s,-(r.height/2-7)*s);g.lineTo((x-r.x-r.width/2)*s,(r.height/2-7)*s);g.stroke();}
}

/** Page 23 keeps the approved full-page illustration. Sound, hint, camera and
 * quality values come exclusively from the controller frame. A frame change
 * rebuilds this page through WorldV4HUD's structural key. */
export function buildLifeReferenceSettings(parent:Node,f:WorldV4HUDFrame,actions:WorldV4HUDActions):boolean{
    if(f.panel!=='settings')return false;
    const q=LIFE_SETTINGS_REFERENCE_PIXELS.settings,u=new ReferenceUI(parent,'reference-23','V61ReferenceSettings');
    const act=(id:string)=>{actions.tap?.();actions.action(id);};
    const close=()=>{actions.tap?.();actions.panel('none');};
    u.background([q.back,q.heading,q.sheet,q.status,q.resume,q.home]);pageShield(u,'SettingsInputShield');
    u.button('ClosePanel',q.back,close,{radius:46});u.art('SettingsTitle',q.heading);
    const sheet=u.node('JournalSheet',q.sheet);sheet.addComponent(BlockInputEvents);
    u.pieces(q.sheet,[...q.switches,q.camera,q.quality],'SettingsPaper',{polygon:roundedReferencePolygon(q.sheet,80)});
    const toggles=[['musicOn','settings.music',f.musicOn!==false],['soundOn','settings.sound',f.soundOn!==false],['storyHints','settings.storyHints',f.storyHints===true]] as const;
    toggles.forEach(([key,id,on],i)=>{
        const source=on?q.switches[0]:q.switches[2],dest=q.switches[i];
        if(source!==dest)u.art('Setting-'+key+'PaperCorners',dest);
        const n=u.button('Setting-'+key,dest,()=>act(id),{source,radius:39.5});
        const state=u.text('State',on?'开':'关',q.switches[i],30);state.node.active=false;moveInto(state.node,n);
    });

    const locked=f.cameraLocked!==false;
    if(!locked)quietRail(u,'CameraQuietRail',q.camera,[587]);
    const camera=u.node('CameraSegments',q.camera);
    q.cameraOptions.forEach((r,i)=>{
        const selected=locked?i===0:i===1,label=i===0?'已锁定':'自由中';
        const n=u.node('CameraMode-'+i,r);moveInto(n,camera);u.tap(n,()=>act(selected?'panel:settings':'camera.lock'));
        // Default values use the exact original pieces. Alternate values keep
        // the same rail and capsule rectangles, with independent current text.
        if(locked||selected){const name=selected?'CameraSelected-'+i:'CameraQuiet-'+i,source=selected?q.cameraOptions[0]:q.cameraOptions[1],skin=!locked&&selected?u.masked(name,source,49,r):u.art(name,source,r,{polygon:roundedReferencePolygon(q.camera,49.5)});moveInto(skin,n);}
        if(selected!== (i===0)){
            const labelRect=R(r.x+36,r.y+23,r.width-72,r.height-46);
            if(selected){const blank=u.art('CameraLabelPaper-'+i,R(396,887,8,44),labelRect);moveInto(blank,n);}
            const text=u.text('CameraLabel-'+i,label,labelRect,45,selected?'#FFF8DC':INK);moveInto(text.node,n);
        }
    });

    const mode=f.quality||'auto';
    if(mode!=='auto')quietRail(u,'QualityQuietRail',q.quality,[500,647]);
    const quality=u.node('QualitySegments',q.quality);
    (['auto','smooth','fine'] as const).forEach((id,i)=>{
        const r=q.qualityOptions[i],selected=mode===id,label=['自动','流畅','精美'][i],n=u.node('Quality-'+id,r);moveInto(n,quality);u.tap(n,()=>act('settings.quality:'+id));
        if(mode==='auto'||selected){const name=selected?'QualitySelected-'+id:'QualityQuiet-'+id,source=selected?q.qualityOptions[0]:q.qualityOptions[i],skin=mode!=='auto'&&selected?u.masked(name,source,49,r):u.art(name,source,r,{polygon:roundedReferencePolygon(q.quality,50)});moveInto(skin,n);}
        if(mode!=='auto'){
            const labelRect=R(r.x+24,r.y+22,r.width-48,r.height-44);
            if(selected){const blank=u.art('QualityLabelPaper-'+id,R(356,1026,10,47),labelRect);moveInto(blank,n);}
            const text=u.text('QualityLabel-'+id,label,labelRect,45,selected?'#FFF8DC':INK);moveInto(text.node,n);
        }
    });

    const status=u.node('LocalSaveStatus',q.status);status.addComponent(BlockInputEvents);
    u.pieces(q.status,[q.saveIcon,q.saveTitle,q.saveScope],'SaveStatusPaper',{polygon:roundedReferencePolygon(q.status,76)});
    if(f.saveReady===false){
        u.art('SaveIconPaper',R(40,1209,17,172),q.saveIcon);
        const at=u.layout;uiV61Art(u.root,'save-status-icons',at.x(q.saveIcon.x+q.saveIcon.width/2),at.y(q.saveIcon.y+q.saveIcon.height/2),q.saveIcon.width*at.scale,q.saveIcon.height*at.scale,1,2,1);
        u.textPatch('SaveState','当前进度尚未保存',q.saveTitle,56,R(295,1207,12,82),INK);
        u.masked('SaveScopeBadge',q.saveScope,q.saveScope.height/2);
        u.textPatch('SaveScope','请保留游戏并重试保存',R(327,1314,441,42),37,R(321,1307,440,5),INK);
    }else{
        u.art('SaveIcon',q.saveIcon);u.art('SaveStateOriginal',q.saveTitle);u.masked('SaveScopeOriginal',q.saveScope,q.saveScope.height/2);
    }
    u.button('ContinueGame',q.resume,()=>act('panel:none'),{radius:q.resume.height/2});
    if(f.homeAvailable)u.button('SettingsModeHome',q.home,()=>act('home.open'),{radius:q.home.height/2});
    else u.art('HomeUnavailablePaper',R(260,1593,320,9),q.home);
    u.gate();return true;
}

// This is the paper silhouette, in original screen pixels. Its separate
// foliage cutouts are kept below; no world pixels are displayed by the card.
const ERROR_CARD_OUTLINE:readonly (readonly [number,number])[]=[
    [206,612],[600,611.3],[604,611.27],[608,611.4],[612,611.54],[616,611.75],[620,612.3],[624,612.96],
    [628,613.7],[632,614.7],[636,615.96],[640,617.63],[644,618.91],[648,621.06],[652,623.31],[656,625.67],
    [660,628.46],[664,631.63],[668,635.26],[672,639],[676,645],[680,651.5],[685,658.5],[692,663.5],
    [700,666.5],[710,669.5],[721,672.5],[732,676.5],[741.23,680.5],[745.64,684.5],[749.65,688.5],[752.57,692.5],
    [755.24,696.5],[757.73,700.5],[759.77,704.5],[761.36,708.5],[762.97,712.5],[764.14,716.5],[765.12,720.5],[765.86,724.5],
    [766.28,728.5],[766.4,732.5],[766,748],[766,1328],[766.55,1332.5],[766.47,1336.5],[765.96,1340.5],[765.27,1344.5],
    [764.52,1348.5],[763.4,1352.5],[762.13,1356.5],[760.49,1360.5],[758.7,1364.5],[756.58,1368.5],[753.95,1372.5],[750.9,1376.5],
    [747.27,1380.5],[743.11,1384.5],[738.08,1388.5],[731.81,1392.5],[723.09,1396.5],[721.7,1397.5],[715.4,1398.5],[714.2,1399.5],
    [713.83,1400.5],[711.82,1404.5],[709.2,1408.5],[706.25,1412.5],[702.9,1416.5],[698.87,1420.5],[693.7,1424.5],[687.68,1428.5],
    [679.94,1432.5],[669.03,1436.5],[660.2,1438.5],[646,1439.25],[182,1439.25],[170.01,1438.5],[160.68,1436.5],[149.71,1432.5],
    [141.97,1428.5],[136.02,1424.5],[131.21,1420.5],[127.18,1416.5],[123.57,1412.5],[120.81,1408.5],[118.04,1404.5],[115.84,1400.5],
    [115.22,1399.5],[113.61,1398.5],[109.27,1397.5],[106.28,1396.5],[97.18,1392.5],[90.96,1388.5],[85.99,1384.5],[81.76,1380.5],
    [78.15,1376.5],[75.1,1372.5],[72.73,1368.5],[70.36,1364.5],[68.46,1360.5],[66.85,1356.5],[65.36,1352.5],[64.2,1348.5],
    [63.34,1344.5],[62.69,1340.5],[62.16,1336.5],[61.93,1332.5],[61.93,1328.5],[62,740],[61.93,736.5],[62.04,732.5],
    [62.2,728.5],[62.74,724.5],[63.4,720.5],[64.26,716.5],[65.19,712.5],[66.86,708.5],[68.7,704.5],[70.66,700.5],
    [72.77,696.5],[75.29,692.5],[78.37,688.5],[81.94,684.5],[86.09,680.5],[91.28,676.5],[97.8,672.5],[106.56,668.5],
    [117,666],[132,645],[152,628],[177,617],
];
const ERROR_FLOWERS:readonly (readonly (readonly [number,number])[])[]=[
    [[71,660],[77,649],[91,640],[103,636],[112,636],[109,626],[109,615],[112,609],[122,610],[132,614],[139,621],[139,606],[142,595],[148,595],[155,601],[161,611],[164,623],[163,630],[168,622],[172,614],[179,606],[189,600],[199,598],[210,601],[208,609],[201,619],[193,625],[180,629],[184,633],[188,640],[188,650],[179,650],[168,646],[157,639],[150,647],[142,655],[135,656],[127,654],[122,662],[106,666],[91,665],[81,663]],
    [[674,616],[681,616],[691,620],[701,629],[707,639],[712,632],[720,625],[725,625],[730,632],[732,642],[730,649],[740,644],[751,644],[758,648],[759,652],[752,658],[744,662],[754,666],[762,674],[766,680],[754,680],[743,677],[732,672],[726,676],[716,677],[708,673],[702,675],[694,668],[690,660],[682,655],[675,645],[672,632],[672,622]],
];

/** Page 28 is only a live input shield, translucent shade and decomposed
 * floating paper card. The actual 3D world remains visible underneath. */
export function buildLifeReferenceSaveError(parent:Node,f:WorldV4HUDFrame,actions:WorldV4HUDActions):boolean{
    if(!f.error)return false;
    const q=LIFE_SETTINGS_REFERENCE_PIXELS.saveError,u=new ReferenceUI(parent,'reference-28','V61ReferenceSaveError'),error=f.error;
    const act=(id:string)=>{actions.tap?.();actions.action(id);};
    pageShield(u,'StatusInputShield',true);
    const card=u.node('StatusCard',q.card);card.addComponent(BlockInputEvents);
    u.art('StatusPaperShadow',R(41,597,747,869),undefined,{polygon:ERROR_CARD_OUTLINE,shadow:{blur:5,dx:0,dy:6,opacity:.22,only:true}});
    const holes=[q.icon,q.title,q.rule,q.message,q.retry,q.stay];
    subtractReferenceRects(q.card,holes).forEach((r,i)=>{
        const left=Math.max(q.card.x,r.x-.45),top=Math.max(q.card.y,r.y-.45),right=Math.min(q.card.x+q.card.width,r.x+r.width+.45),bottom=Math.min(q.card.y+q.card.height,r.y+r.height+.45);
        u.masked('StatusPaper-'+i,R(left,top,right-left,bottom-top),0,undefined,ERROR_CARD_OUTLINE);
    });
    q.flowers.forEach((r,i)=>u.masked('StatusFlowers-'+i,r,0,undefined,ERROR_FLOWERS[i]));
    u.art('StatusSaveIcon',q.icon);u.art('StatusTitle',q.title);u.art('StatusRule',q.rule);
    // The frame text can explain the actual failing write. Never show a baked
    // generic success state or replace the supplied retry/stay actions.
    u.textPatch('StatusMessage',error.message||'本次进度暂留在游戏中。\n请重试保存，先不要关闭游戏。',q.message,36,R(136,1020,560,10),INK,true);
    // This rectangle is safely inside the paper, unlike the card outline or
    // flowers. Only the paper around this rounded action is restored.
    u.art('RetryPaperCorners',q.retry);
    const retry=u.art('RetryAction',q.retry,q.retry,{polygon:roundedReferencePolygon(q.retry,q.retry.height/2),originalBackdrop:true});
    u.tap(retry,()=>act(error.retry.id),error.retry.enabled!==false);
    if(error.retry.label!=='重试保存'){
        const r=R(223,1197,385,73);u.textPatch('RetryLabel',error.retry.label,r,58,R(192,1198,18,68),'#FFF8DC');
    }
    if(error.stay){
        u.button('StayInGame',q.stay,()=>act(error.stay!.id),{enabled:error.stay.enabled!==false});
        if(error.stay.label!=='继续留在游戏中')u.textPatch('StayLabel',error.stay.label,R(274,1323,284,50),34,R(250,1324,14,51),'#796039');
    }else u.art('NoStayActionPaper',R(250,1324,14,60),q.stay);
    u.gate();return true;
}

import { BlockInputEvents, Graphics, Mask, Node, Sprite, UITransform } from 'cc';
import type { Controls, Frame } from '../contracts/Presentation';
import type { Viewport } from './Responsive';
import { fullScreenBounds } from './Responsive';
import { CampaignReferenceSurface, campaignRoundContour, cr, paperMapRect } from './CampaignReferenceSurface';
import { v4Color, v4Icon, v4Node, v4Text } from '../world/v4/WorldV4UIArt';
import { referencePageGate, referenceSlice, type ReferenceBoard, type ReferenceRect } from './UIReferenceAtlas';
import { uiV61Art } from './UIV61Assets';
import { pic } from './LockedUI';
import { sizes } from '../actors/StationSizes';
import { getClosedGates } from '../gameplay/core/rules';

const FACILITIES:Record<string,string>={cold:'冷藏',tall:'高顶',water:'水槽'};
const REASONS:Record<string,string>={capacity:'座位不足',facility:'设施不匹配',blocked:'通路被占',noStop:'停靠位已满',gate:'先释放联动栏杆'};
// The hint sheet's painted leaves extend beyond a mathematical rounded card.
// These source-position corner pieces keep the original paper overlap and
// trace the exterior leaf/frame silhouette; they never enlarge a hit target.
const HINT_CARD_CORNERS:readonly {name:string;rect:ReferenceRect;polygon:readonly(readonly[number,number])[]}[]=[
    {name:'ChoiceLeafUpperLeft',rect:cr(61,698,134,117),polygon:[[69,813],[193,813],[193,709],[176,709],[164,705],[152,702],[140,702],[136,708],[125,706],[113,704],[100,706],[89,710],[84,714],[91,723],[97,727],[85,731],[76,736],[70,743],[65,751],[63,758],[73,758],[70,769],[68,786]]},
    {name:'ChoiceLeafUpperRight',rect:cr(672,698,127,117),polygon:[[674,700],[706,702],[729,704],[744,709],[757,718],[770,731],[780,745],[788,763],[794,785],[796,813],[674,813]]},
    {name:'ChoiceFlowerLowerLeft',rect:cr(42,1186,153,154),polygon:[[193,1188],[193,1337],[156,1337],[138,1334],[120,1330],[105,1324],[92,1316],[81,1304],[73,1290],[69,1276],[67,1259],[63,1252],[60,1244],[64,1240],[72,1241],[72,1236],[63,1231],[57,1224],[52,1214],[46,1200],[45,1196],[54,1194],[66,1196],[69,1198],[69,1188]]},
    {name:'ChoiceFlowerLowerRight',rect:cr(663,1186,153,155),polygon:[[665,1188],[794,1188],[794,1227],[802,1226],[812,1227],[814,1230],[811,1241],[804,1254],[793,1263],[800,1268],[803,1273],[798,1282],[787,1289],[780,1301],[769,1315],[755,1327],[737,1335],[718,1338],[665,1338]]},
];
export const RESCUE_REFERENCE_PIXELS={
    play:{width:863,height:1822,brand:cr(261,7,326,114),title:cr(88,121,709,127),back:cr(17,147,82,80),status:cr(234,224,397,65),
        queue:cr(39,295,785,177),cards:[cr(27,1322,232,115),cr(311,1322,235,115),cr(593,1322,235,115)],
        feedback:cr(23,1451,820,184),hint:cr(38,1654,277,100),undo:cr(326,1652,232,103),retry:cr(568,1652,260,103)},
    expanded:{width:852,height:1846,brand:cr(257,10,331,115),title:cr(91,121,700,131),back:cr(14,147,83,79),status:cr(233,229,390,60),
        queue:cr(38,297,775,180),cards:[cr(26,1341,229,107),cr(307,1342,231,109),cr(590,1341,234,110)],
        feedback:cr(23,1478,807,182),fold:cr(634,1475,183,61),hint:cr(35,1678,274,95),undo:cr(318,1678,232,96),retry:cr(561,1677,260,98)},
    collapsed:{width:934,height:1684,brand:cr(281,8,343,116),title:cr(92,127,770,133),back:cr(17,156,82,78),status:cr(252,234,409,63),
        queue:cr(40,306,855,177),cards:[cr(40,1234,237,109),cr(350,1234,241,109),cr(657,1234,249,109)],
        feedback:cr(27,1352,874,145),fold:cr(687,1369,207,66),hint:cr(39,1541,296,99),undo:cr(345,1541,253,99),retry:cr(607,1541,290,99)},
    linked:{width:863,height:1823,brand:cr(262,7,326,111),title:cr(78,121,708,125),back:cr(17,147,82,80),status:cr(235,224,396,65),
        queue:cr(39,295,785,177),cards:[cr(77,1304,202,62),cr(606,1304,171,62)],feedback:cr(19,1418,825,219),
        close:cr(771,1403,70,72),hint:cr(38,1654,277,100),undo:cr(128,1650,269,104),retry:cr(463,1650,275,104)},
    won:{width:852,height:1846,brand:cr(196,35,442,169),title:cr(101,205,642,151),stars:[cr(185,355,161,143),cr(348,346,158,147),cr(510,354,157,145)],
        welcome:cr(104,1015,646,98),stats:cr(31,1120,791,152),reward:cr(154,1286,544,99),next:cr(94,1405,666,161),visit:cr(163,1599,526,92),replay:cr(351,1708,151,49)},
    bonus:{width:852,height:1846,brand:cr(196,35,442,169),title:cr(101,205,642,151),stars:[cr(185,355,161,143),cr(348,346,158,147),cr(510,354,157,145)],
        welcome:cr(104,1014,646,100),stats:cr(31,1120,791,151),reward:cr(105,1283,643,94),next:cr(75,1390,706,151),offer:cr(34,1558,787,187),watch:cr(523,1595,252,77),replay:cr(351,1753,151,49)},
} as const;
export interface ReferenceRescueActions {
    hidden:boolean;modal:'hint'|'bonus'|'lesson'|undefined;lessonDismissed:boolean;
    invoke(fn:()=>void,allowSettled?:boolean,modalAction?:boolean):void;
    fold():void;showModal(kind:'hint'|'bonus'):void;closeModal():void;dismissLesson():void;
}

function panelClip(s:CampaignReferenceSurface,name:string,r:ReferenceRect,radius:number,holes:readonly ReferenceRect[]=[],originalBackdrop=false,outline?:readonly(readonly[number,number])[]):Node{
    const holder=s.node(name,r);holder.addComponent(BlockInputEvents);
    const artwork=v4Node(holder,'OriginalPieces',-r.x-r.width/2,r.y+r.height/2,s.width,s.height);
    // Soft RGBA artwork stays outside the stencil. Only writable content is
    // clipped, so the GPU mask cannot turn its antialiased border hard again.
    s.pieces(name+'Part',r,holes,artwork,{polygon:outline||campaignRoundContour(r,radius),...(originalBackdrop?{originalBackdrop:true}:{})});
    const dynamic=v4Node(holder,'DynamicClip',0,0,r.width,r.height);roundControl(dynamic,radius);
    return v4Node(dynamic,'DynamicOrigin',-r.x-r.width/2,r.y+r.height/2,s.width,s.height);
}
function vehiclePaper(s:CampaignReferenceSurface,b:Node,source:ReferenceRect,dest:ReferenceRect):Node{
    const origin=v4Node(b,'VehicleFaceOrigin',-dest.x-dest.width/2,dest.y+dest.height/2,s.width,s.height);
    s.paper('OriginalControl',source,dest,origin,{radius:27});
    return origin;
}
function carSeatSource(board:ReferenceBoard,source:ReferenceRect):ReferenceRect{
    return board==='reference-38'?cr(source.x+44,source.y+54,150,44)
        :board==='reference-37'?cr(source.x+40,source.y+53,147,45):cr(source.x+40,source.y+59,148,46);
}
function feedbackLayers(s:CampaignReferenceSurface,r:ReferenceRect,message:string):void{
    const source=RESCUE_REFERENCE_PIXELS.play.feedback,card=s.node('DispatchFeedback',r),origin=v4Node(card,'FeedbackOrigin',-r.x-r.width/2,r.y+r.height/2,s.width,s.height);
    const map=(p:ReferenceRect)=>cr(r.x+(p.x-source.x)*r.width/source.width,r.y+(p.y-source.y)*r.height/source.height,p.width*r.width/source.width,p.height*r.height/source.height);
    const draw=(name:string,p:ReferenceRect,alpha?:{polygon:readonly(readonly[number,number])[]})=>{const d=map(p);return referenceSlice(origin,'reference-19',p,d.x+d.width/2,-d.y-d.height/2,d.width,d.height,{name,alpha});};
    // The reference's painted frame, rabbit and leaves are independent layers.
    // Writable paper never reaches either ornament or the white/gold rim.
    draw('FeedbackPaperFrame',source,{polygon:[[24,1510],[27,1495],[35,1479],[49,1465],[68,1456],[92,1452],[778,1452],[799,1458],[818,1472],[832,1492],[840,1514],[840,1585],[834,1606],[818,1623],[796,1632],[73,1634],[49,1626],[32,1607],[24,1585]]});
    const paper=cr(268,1483,542,125),paperDest=map(paper),sample=cr(654,1555,99,52);
    // A roomy original paper sample keeps the texture. Two interior rectangles
    // stop above/before the right leaf instead of cutting an L through it.
    for(const [i,p]of[cr(paper.x,paper.y,paper.width,80),cr(paper.x,paper.y+80,492,paper.height-80)].entries()){
        const d=map(p);referenceSlice(origin,'reference-19',sample,d.x+d.width/2,-d.y-d.height/2,d.width,d.height,{name:'FeedbackWritablePaper'+i});
    }
    draw('FeedbackRabbit',cr(75,1469,183,157),{polygon:[[77,1514],[81,1497],[92,1489],[108,1491],[132,1507],[137,1490],[140,1478],[152,1470],[164,1470],[176,1479],[183,1495],[181,1523],[181,1536],[199,1548],[215,1566],[228,1590],[227,1607],[216,1620],[196,1626],[142,1626],[122,1621],[110,1611],[108,1593],[112,1577],[126,1556],[116,1550],[91,1539],[81,1527]]});
    draw('FeedbackRabbitAttention',cr(198,1468,61,78),{polygon:[[199,1508],[206,1470],[215,1469],[227,1475],[220,1491],[233,1483],[241,1488],[252,1505],[231,1518],[254,1516],[258,1534],[238,1536],[226,1533],[220,1522],[215,1516],[208,1512]]});
    draw('FeedbackLeafLeft',cr(4,1569,92,68),{polygon:[[4,1594],[15,1583],[32,1585],[33,1571],[47,1574],[57,1585],[67,1586],[77,1583],[94,1591],[88,1604],[76,1616],[62,1619],[64,1635],[55,1636],[48,1621],[36,1630],[24,1628],[28,1614],[15,1608]]});
    draw('FeedbackLeafRight',cr(763,1570,100,69),{polygon:[[764,1598],[781,1586],[798,1588],[802,1579],[824,1571],[822,1587],[837,1577],[861,1581],[852,1597],[838,1610],[837,1628],[823,1629],[810,1621],[803,1637],[796,1639],[796,1621],[782,1619],[771,1610]]});
    s.text('Feedback',message,cr(paperDest.x,paperDest.y,paperDest.width-26,paperDest.height),34,'#214E25',true,origin);
    referencePageGate(card,'reference-19',{local:true});
}
function roundControl(node:Node,radius?:number):Node{
    const t=node.getComponent(UITransform)!,mask=node.addComponent(Mask);mask.type=Mask.Type.GRAPHICS_STENCIL;
    const g=node.getComponent(Graphics)||node.addComponent(Graphics);g.clear();g.fillColor=v4Color('#FFFFFF');g.roundRect(-t.width/2,-t.height/2,t.width,t.height,radius??t.height*.48);g.fill();return node;
}

export function drawReferenceRescue(page:Node,f:Frame,v:Viewport,controls:Controls,a:ReferenceRescueActions):void{
    const active=!f.busy&&!f.adPending,won=f.state.status==='won'&&!f.busy;
    if(won)drawWon(page,f,v,controls,a,active);else drawPlay(page,f,v,controls,a,active);
    if(a.modal==='hint'||a.modal==='bonus'||a.modal==='lesson'&&f.index<260)drawModal(page,f,v,controls,a,active);
    if(f.adPending){
        const n=v4Node(page,'AdPending',(v.left+v.right)/2,(v.top+v.bottom)/2,Math.min(330,v.width-30),110);n.addComponent(BlockInputEvents);fullScreenBounds(n);
        const g=n.addComponent(Graphics);g.fillColor=v4Color('#FFF3D6');g.roundRect(-155,-55,310,110,24);g.fill();
        v4Text(n,'Copy',f.adPlacement==='between_levels'?'插屏广告正在准备…\n结束后继续下一关':'视频正在准备…\n请稍候，当前关卡已保留',0,0,285,85,17,'#214E25',true,1);
    }
}

function drawPlay(page:Node,f:Frame,v:Viewport,controls:Controls,a:ReferenceRescueActions,active:boolean):void{
    const tutorial=f.index<20,collapsed=tutorial&&a.hidden,linked=f.index===260;
    const spec=linked?RESCUE_REFERENCE_PIXELS.linked:collapsed?RESCUE_REFERENCE_PIXELS.collapsed:tutorial?RESCUE_REFERENCE_PIXELS.expanded:RESCUE_REFERENCE_PIXELS.play;
    const board:ReferenceBoard=linked?'reference-31':collapsed?'reference-38':tutorial?'reference-37':'reference-19',s=new CampaignReferenceSurface(page,board,spec.width,spec.height,v,'PuzzleReferenceCanvas');
    s.button('Settings',spec.brand,'设置',()=>a.invoke(()=>controls.settings()),active,false);
    s.art('Brand',spec.brand);
    const titleContent=panelClip(s,'MissionTitlePanel',spec.title,64,[],true);s.button('Menu',spec.back,'章节地图',()=>a.invoke(()=>controls.menu()),active,!linked,spec.back,{radius:spec.back.height*.48,originalBackdrop:true});
    const title=linked?'新规则 · 联动闸门':'第'+(f.index+1)+'关 · '+f.mission.title;
    s.value('Number',title,linked?'新规则 · 联动闸门':'第3关 · 企鹅的冷藏车',cr(spec.title.x+49,spec.title.y+22,spec.title.width-90,83),cr(spec.title.x+46,spec.title.y+27,6,62),55,'#214E25',titleContent);
    const progressContent=panelClip(s,'MissionProgress',spec.status,32,[],true),arrived=f.mission.level.goals.filter(id=>f.state.arrived.includes(id)).length;
    s.value('Arrivals','已送达'+arrived+'/'+f.mission.level.goals.length+' · 步数'+f.moves,linked?'已送达1/2 · 步数1':'已送达0/3 · 步数0',cr(spec.status.x+38,spec.status.y+12,spec.status.width-76,43),cr(spec.status.x+20,spec.status.y+13,7,spec.status.height-26),36,'#214E25',progressContent);
    const count=f.mission.level.vehicles.length,sourceCards=spec.cards,normal=!linked;
    f.mission.level.vehicles.forEach((vehicle,i)=>{
        const source=sourceCards[Math.min(i,sourceCards.length-1)],dest=count===sourceCards.length?source:cr(25+i*(spec.width-50)/count,source.y,(spec.width-50)/count-10,source.height),car=f.state.vehicles.find(c=>c.id===vehicle.id)!,present=car.node!==null;
        const b=s.button('Vehicle'+(i+1),dest,(i+1)+'号车',()=>a.invoke(()=>controls.select(vehicle.id),false),active&&present&&f.state.status==='playing',false);b.name='Vehicle'+(i+1);
        const facility=vehicle.facilities.length?vehicle.facilities.map(id=>FACILITIES[id]).filter(Boolean).join('+')+'车':'普通车',used=car.passengers.reduce((sum,id)=>sum+(f.mission.level.animals.find(animal=>animal.id===id)?.seats||0),0);
        const actual=(i+1)+'号 '+facility,defaultFacility=i===1?'2号 冷藏车':(i+1)+'号 普通车';
        const nameRect=cr(dest.x+12,dest.y+5,dest.width-24,normal?45:dest.height-10);
        const exactCount=count===sourceCards.length;
        if(normal){
            const seats=present?used+'/'+vehicle.capacity+'座':'已归园',expectedSeats='0/'+(i===2?2:1)+'座';
            const unchanged=exactCount&&actual===defaultFacility&&seats===expectedSeats;
            // A live card reuses the first approved plain card. Its curved
            // frame and seat capsule stay intact; only old glyphs are erased.
            const template=unchanged?source:sourceCards[0],face=vehiclePaper(s,b,template,dest);
            if(!unchanged){
                // Each approved first-card template has slightly different
                // glyph baselines. Cover its complete ink plus two source
                // pixels without reaching the gold rim or seat capsule.
                const headingInk=board==='reference-37'?cr(template.x+38,template.y+9,158,36)
                    :board==='reference-38'?cr(template.x+41,template.y+15,160,34):cr(template.x+38,template.y+15,160,36);
                const heading=paperMapRect(template,dest,headingInk);
                s.clear('VehicleTitlePaper'+i,heading,cr(template.x+18,template.y+32,18,17),face);
                const seat=carSeatSource(board,template),seatInk=cr(seat.x+28,seat.y+6,seat.width-56,seat.height-12),seatsRect=paperMapRect(template,dest,seatInk);
                const seatClearInk=board==='reference-37'?cr(seat.x+33,seat.y+3,87,34)
                    :board==='reference-38'?cr(seat.x+33,seat.y+6,88,32):cr(seat.x+34,seat.y+5,87,33);
                s.clear('VehicleSeatPaper'+i,paperMapRect(template,dest,seatClearInk),cr(seat.x+20,seat.y+12,10,seat.height-24),face);
                const cold=vehicle.facilities.includes('cold'),titleRect=cr(dest.x+14,dest.y+8,dest.width-(cold?51:28),43);
                s.text('Facility'+i,actual.replace('号 ','号'),titleRect,count>3?28:37,'#214E25',true,face);
                s.text('Seats'+i,seats,seatsRect,count>3?27:35,'#214E25',true,face);
                if(cold){const badgeSource=board==='reference-38'?cr(534,1247,47,47):board==='reference-37'?cr(481,1344,47,47):cr(486,1335,47,47),badge=cr(dest.x+dest.width-45,dest.y+12,34,34);
                    s.art('VehicleColdBadge'+i,badgeSource,badge,face,{polygon:[[badgeSource.x+23,badgeSource.y],[badgeSource.x+29,badgeSource.y+6],[badgeSource.x+37,badgeSource.y+6],[badgeSource.x+40,badgeSource.y+15],[badgeSource.x+47,badgeSource.y+23],[badgeSource.x+40,badgeSource.y+31],[badgeSource.x+37,badgeSource.y+41],[badgeSource.x+29,badgeSource.y+41],[badgeSource.x+23,badgeSource.y+47],[badgeSource.x+17,badgeSource.y+41],[badgeSource.x+8,badgeSource.y+41],[badgeSource.x+6,badgeSource.y+31],[badgeSource.x,badgeSource.y+23],[badgeSource.x+6,badgeSource.y+15],[badgeSource.x+8,badgeSource.y+6],[badgeSource.x+17,badgeSource.y+6]]});
                }
            }
        }
        else{const face=vehiclePaper(s,b,source,dest);s.value('Facility'+i,present?used+'/'+vehicle.capacity+'座':(i+1)+'号已出站',i===0?'1号已出站':'0/1座',nameRect,cr(625,1320,6,30),32,'#214E25',face);}
        if(f.hintVehicle===vehicle.id){const glow=v4Node(b,'HintOutline',0,0,dest.width,dest.height),g=glow.addComponent(Graphics);g.strokeColor=v4Color('#B7EA27');g.lineWidth=5;g.roundRect(-dest.width/2+3,-dest.height/2+3,dest.width-6,dest.height-6,24);g.stroke();}
    });
    const foxIntro=f.index===5&&f.moves===0&&!f.message&&!f.rejection;
    let message=f.message||f.mission.brief;
    if(f.index===2&&f.moves===0&&!f.message)message='先点1号普通车接兔子\n把冷藏车留给企鹅';
    if(foxIntro)message='送7只入园。狐狸占一座，\n普通车也能接。';
    if(linked&&!f.message&&!f.rejection){const closed=getClosedGates(f.mission.level,f.state);message=closed.length?'先让标记车辆出站\n打开联动通路后，再接伙伴':'标记车辆已出站，通路开放\n现在安排后面的车接伙伴';}
    if(f.state.status==='stuck')message='当前顺序受阻。免费撤回一步，再安排车辆。';
    if(f.rejection)message=(REASONS[f.rejection.reason]||'调整一下顺序')+'：'+f.message;
    const must=!!f.message||!!f.rejection||!!f.hintVehicle||f.state.status==='stuck';
    if((!collapsed||must)&&(!linked||!a.lessonDismissed||must)){
        const feedback=spec.feedback,r=collapsed?cr(feedback.x,feedback.y,640,145):feedback;
        if(collapsed){
            feedbackLayers(s,r,message);
        }
        else{
            const holes=tutorial?[RESCUE_REFERENCE_PIXELS.expanded.fold]:linked?[RESCUE_REFERENCE_PIXELS.linked.close]:[];
            const content=panelClip(s,'DispatchFeedback',r,50,holes,!linked);
            const expected=linked?'1号已出站，2号通路开放。\n现在点2号车接下一只兔子。':'先点1号普通车接兔子\n把冷藏车留给企鹅';
            if(message!==expected){
                // Erase only the two original text runs. The second run ends
                // before the right leaf, and the left edge stays beyond the
                // rabbit's attention marks / divider.
                const patches=linked?[cr(209,1466,613,67),cr(209,1533,536,70)]
                    :tutorial?[cr(240,1519,410,62),cr(240,1581,370,55)]
                    :[cr(268,1483,542,80),cr(268,1563,492,45)];
                const sample=linked?cr(650,1589,80,25):tutorial?cr(664,1555,75,52):cr(654,1555,99,52);
                patches.forEach((p,i)=>s.clear('FeedbackWritablePaper'+i,p,sample,content));
            }
            const textRect=foxIntro?cr(r.x+240,r.y+66,r.width-310,r.height-89):cr(r.x+(linked?195:240),r.y+40,r.width-(linked?280:310),r.height-63);
            s.text('Feedback',message,textRect,linked?42:foxIntro?40:43,'#214E25',message!==expected,content);
        }
    }
    if(tutorial){const r=collapsed?RESCUE_REFERENCE_PIXELS.collapsed.fold:RESCUE_REFERENCE_PIXELS.expanded.fold;s.button('TutorialFold',r,collapsed?'展开指引':'收起指引',()=>a.invoke(a.fold),active,true,r,{radius:r.height*.48,originalBackdrop:true});}
    if(linked&&!a.lessonDismissed){
        s.button('LessonContinue',RESCUE_REFERENCE_PIXELS.linked.close,'收起指引',()=>a.dismissLesson(),active);
        // Linked-gate lessons keep the actual board visible and can be closed
        // without adding a separate fictitious switch or changing rule state.
    }
    const hintRequiresAd=!!f.hintRequiresAd&&!f.hintUnlocked;
    const hintLabel=f.hintUnlocked?(f.hintVehicle?'已获提示':'再看提示'):hintRequiresAd?'广告提示':'首次免费';
    const askHint=()=>a.invoke(()=>{if(f.hintVehicle)return;if(hintRequiresAd)a.showModal('hint');else controls.hint();});
    if(!linked)s.button('Hint',spec.hint,hintLabel,askHint,active&&!f.hintVehicle,true,spec.hint,{radius:spec.hint.height*.48,originalBackdrop:true});
    else {const r=cr(19,1667,83,78);s.button('Hint',r,hintLabel,askHint,active&&!f.hintVehicle,false);if(a.lessonDismissed)s.text('HintLabel','提示',r,28);}
    if(!linked){
        // Only replace the original four-character ink. The bulb, its rays,
        // the gold perimeter and soft PNG corners keep their source pixels.
        // Each gap sample is free of green ink; the former strip crossed a
        // bulb ray on the expanded/collapsed boards and could stretch it.
        const clear=board==='reference-37'?cr(144,1703,137,40):board==='reference-38'?cr(153,1568,150,40):cr(146,1681,138,38);
        const sample=board==='reference-37'?cr(139,1703,4,40):board==='reference-38'?cr(150,1568,3,40):cr(140,1681,4,38);
        s.clear('HintActionClear',clear,sample);
        s.text('HintAction',hintLabel,cr(spec.hint.x+100,spec.hint.y+24,spec.hint.width-123,47),36);
    }
    s.button('Undo',spec.undo,'撤回',()=>a.invoke(()=>controls.undo()),active&&f.canUndo,true,spec.undo,{radius:spec.undo.height*.48,originalBackdrop:true});
    if(f.canUndo&&!linked){const src=RESCUE_REFERENCE_PIXELS.linked.undo;const btn=s.root.getChildByName('Undo');if(btn){const layer=v4Node(btn,'EnabledUndoFace',0,0,spec.undo.width,spec.undo.height);referenceSlice(layer,'reference-31',src,0,0,spec.undo.width,spec.undo.height,{name:'OriginalEnabledUndo',alpha:{radius:src.height*.48}});referencePageGate(btn,'reference-31',{local:true});}}
    s.button('Retry',spec.retry,'重试',()=>a.invoke(()=>controls.restart()),active,true,spec.retry,{radius:spec.retry.height*.48,originalBackdrop:true});
    if(f.state.status==='stuck')drawStuck(page,f,v,controls,a,active);
}

function drawWon(page:Node,f:Frame,v:Viewport,controls:Controls,a:ReferenceRescueActions,active:boolean):void{
    const available=!!f.bonusAvailable&&!f.bonusClaimed&&!!controls.bonus,bonusPage=available||!!f.bonusClaimed,p=bonusPage?RESCUE_REFERENCE_PIXELS.bonus:RESCUE_REFERENCE_PIXELS.won,s=new CampaignReferenceSurface(page,bonusPage?'reference-35':'reference-22',p.width,p.height,v,'VictoryReferenceCanvas');
    const holes=[p.brand,p.title,...p.stars,p.welcome,p.stats,p.reward,p.next,p.replay,bonusPage?RESCUE_REFERENCE_PIXELS.bonus.offer:RESCUE_REFERENCE_PIXELS.won.visit];
    s.pieces('VictoryBackdrop',cr(0,0,p.width,p.height),holes);s.art('Brand',p.brand);s.art('VictoryHeading',p.title);s.button('Share',p.brand,'分享成绩',()=>a.invoke(()=>controls.share?.()),active&&!!controls.share,false);
    p.stars.forEach((r,i)=>{const n=s.art('ResultStar'+i,r);if(i>=f.stars){const sp=n.getComponent(Sprite);if(sp)sp.color=v4Color('#A4A89B');}});
    // These controls remain at their approved source coordinates. Their opaque
    // source backing preserves the paper/shadow under the soft PNG perimeter.
    s.art('WelcomeHome',p.welcome,p.welcome,s.root,{radius:p.welcome.height*.48},true);const welcome=bonusPage?'第'+(f.index+1)+'关 · '+(f.stars===3?'最优通关':'救援完成'):f.state.arrived.length+'只动物都到家了';
    const resultFeedback=f.message||(f.bonusClaimed?'本关额外奖励已领取。':'');
    s.value(resultFeedback?'ResultFeedback':'Welcome',resultFeedback||welcome,bonusPage?'第17关 · 最优通关':'3只动物都到家了',cr(210,1033,441,59),cr(204,1090,458,7),resultFeedback?31:47);
    s.art('StatsCard',p.stats,p.stats,s.root,{radius:44},true);
    s.value('StatsArrived','已送达'+f.state.arrived.length+'/'+f.mission.level.goals.length,bonusPage?'已送达7/7':'已送达3/3',cr(82,1156,351,77),cr(67,1158,9,75),56);
    s.value('StatsMoves','用了'+f.moves+'步',bonusPage?'用了4步':'用了3步',cr(496,1156,280,77),cr(781,1158,9,75),56);
    s.text('Stats','已送达'+f.state.arrived.length+'/'+f.mission.level.goals.length+' · 用了'+f.moves+'步',cr(84,1156,686,77),56,'#214E25',false);
    s.art('RewardCard',p.reward,p.reward,s.root,{radius:40},true);s.value('Reward',f.reward?(bonusPage?'已获得：':'')+'挑战金币+'+f.reward:'本关记录已保留',bonusPage?'已获得：挑战金币+3':'挑战金币+3',cr(bonusPage?267:343,1302,bonusPage?440:282,60),cr(bonusPage?268:346,1361,bonusPage?440:280,7),bonusPage?43:45);
    const nextLabel=f.index+1<f.total?'下一关':'回到章节地图';s.button('Continue',p.next,nextLabel,()=>a.invoke(()=>controls.next()),active,true,p.next,{radius:p.next.height*.48},true);
    s.value('ContinueCaption',nextLabel,'下一关',cr(p.next.x+94,p.next.y+31,p.next.width-188,91),cr(p.next.x+51,p.next.y+32,21,92),nextLabel==='下一关'?87:57,'#FFF8DB');
    if(bonusPage){
        const offer=RESCUE_REFERENCE_PIXELS.bonus.offer,watch=RESCUE_REFERENCE_PIXELS.bonus.watch;
        s.art('BonusOfferBackdrop',offer);
        panelClip(s,'BonusOffer',offer,65,[watch],true);
        if(available)s.button('CompletionBonus',watch,'看广告领取',()=>a.invoke(()=>a.showModal('bonus')),active,true,watch,{radius:watch.height*.48},true);
        else{
            // Keep the approved offer geometry as a receipt after claiming;
            // the next-level target must not move when the ad flow finishes.
            s.art('BonusClaimed',watch,watch,s.root,{radius:watch.height*.48},true);
            s.value('BonusClaimedCaption','已领取','看广告领取',cr(560,1612,181,39),cr(544,1612,13,39),36);
            s.value('BonusReceipt','额外2金币已到账','完整观看后领取，本关限一次',cr(255,1687,345,34),cr(246,1687,8,34),28,'#5D5438');
        }
    }else{
        const r=RESCUE_REFERENCE_PIXELS.won.visit,label=f.visitorSpecies?'去园区看看新访客':'返回动物乐园';
        s.button('VisitNewGuest',r,label,()=>a.invoke(()=>controls.visitor?.()),active&&!!controls.visitor,true,r,{radius:r.height*.48},true);
        // Only the lettering inside the original button changes. Its outline,
        // surrounding glow and source-position background stay untouched.
        s.value('VisitCaption',label,'去园区看看新访客',cr(237,1614,379,54),cr(213,1614,21,54),46);
    }
    s.button('Replay',p.replay,'重玩本关',()=>a.invoke(()=>controls.restart()),active,true,p.replay,{radius:p.replay.height*.48},true);
}

function drawStuck(page:Node,f:Frame,v:Viewport,controls:Controls,a:ReferenceRescueActions,active:boolean):void{
    const s=new CampaignReferenceSurface(page,'reference-21',862,1824,v,'StuckReferenceCanvas'),card=cr(17,1187,830,605),undo=cr(194,1547,472,123),retry=cr(277,1681,309,82);
    // The original upper corners are slightly asymmetric. A generic radius
    // retained old brown paving outside the gold edge (e.g. 55,1194). These
    // measured points keep the bright rim and leave the lower garden contour
    // unchanged; the card rectangle, writable content and hit areas stay put.
    const rounded=campaignRoundContour(card,69),quarter=rounded.length/4;
    const outline:readonly(readonly[number,number])[]=[
        [773,1187],[784.5,1188],[792.5,1190],[803,1194],[814,1200],[825,1210],[833,1220],[840.5,1235],[845,1250],[845.5,1260],[845.5,1660],[847,1685],
        ...rounded.slice(quarter,quarter*3),
        [17,1260],[17.5,1250],[21,1235],[28,1220],[36,1210],[48,1200],[58,1194],[68,1190],[77,1188],[91,1187],
    ];
    const content=panelClip(s,'StuckRecovery',card,69,[undo,retry],false,outline);
    const head=f.mission.level.animals.find(x=>x.id===f.state.queue[0]),coldGone=f.mission.level.vehicles.some(x=>x.facilities.includes('cold')&&f.state.vehicles.find(c=>c.id===x.id)?.node===null),sample=head?.species==='penguin'&&coldGone;
    if(!sample){
        s.value('StuckReason',f.rejection?REASONS[f.rejection.reason]||'调整车辆顺序':'调整车辆顺序，让伙伴顺利上车。','冷藏车已出站，\n企鹅还在等车。',cr(359,1313,364,112),cr(730,1350,8,50),41,'#214E25',content);s.value('RecoveryExplanation','免费撤回，不丢失本关进度','撤回上一步，先让普通车接兔子。',cr(108,1468,646,61),cr(95,1463,20,64),39,'#214E25',content);
        s.clear('RecoveryAnimalClear',cr(49,1278,277,183),cr(55,1320,10,130),content);
        if(head){const key='actor-'+head.species,[sw,sh]=sizes[key],scale=Math.min(225/sw,175/sh),w=sw*scale,h=sh*scale,n=pic(content,'RecoveryAnimal','uistation',key,540-w*1.5,960-h*1.5,w*3,h*3);n.setPosition(185,-1376,0);}
    }
    // The sheet has rectangular holes for these independently clickable
    // controls. Keep its same-position paper beneath each transparent corner.
    s.button('RecoverUndo',undo,'撤回上一步',()=>a.invoke(()=>controls.undo()),active&&f.canUndo,true,undo,{radius:undo.height*.48},true);
    s.button('StuckRetry',retry,'重试本关',()=>a.invoke(()=>controls.restart()),active,true,retry,{radius:retry.height*.48},true);
}

function drawModal(page:Node,f:Frame,v:Viewport,controls:Controls,a:ReferenceRescueActions,active:boolean):void{
    const shade=v4Node(page,'ModalInputShield',(v.left+v.right)/2,(v.top+v.bottom)/2,v.width,v.height);shade.addComponent(BlockInputEvents);fullScreenBounds(shade);const g=shade.addComponent(Graphics);g.fillColor=v4Color('#142C1C',145);g.rect(-v.width/2,-v.height/2,v.width,v.height);g.fill();
    const lesson=a.modal==='lesson',bonus=a.modal==='bonus',s=new CampaignReferenceSurface(page,lesson?'reference-30':'reference-20',lesson?864:863,lesson?1821:1822,v,'ChoiceReferenceCanvas');
    if(lesson){
        const body=cr(45,507,775,946),heading=cr(192,468,491,96),go=cr(260,1316,345,109);panelClip(s,'ChoiceCard',body,78,[go]);panelClip(s,'ChoiceTitle',heading,45);
        s.button('LessonContinue',go,'知道了',a.dismissLesson,active,true,go,{radius:go.height*.48},true);return;
    }
    const card=cr(69,704,727,635),heading=cr(165,686,535,140),watch=cr(145,988,579,123),decline=cr(167,1131,531,92);
    const content=panelClip(s,'ChoiceCard',card,65,[watch,decline]),titleContent=panelClip(s,'ChoiceTitle',heading,65);
    for(const corner of HINT_CARD_CORNERS)s.art(corner.name,corner.rect,corner.rect,s.root,{polygon:corner.polygon});
    const crest=s.node('HintCrest',cr(279,613,306,96));uiV61Art(crest,'hint-crown-cutout',0,0,306,96);referencePageGate(crest,'hint-crown-cutout',{local:true});
    if(bonus){s.value('ModalTitle','额外奖励','获取本步提示',cr(235,720,404,79),cr(229,795,413,10),60,'#214E25',titleContent);s.value('Explanation','完整观看视频，额外领取2枚挑战金币。\n本关只领取一次。','完整观看视频，获得当前\n局面的下一步提示。',cr(167,846,532,117),cr(143,847,17,113),41,'#214E25',content);}
    // Only restore the original paper inside this unchanged sheet. The outer
    // floating card still uses true alpha against the live, dimmed puzzle.
    s.button('WatchReward',watch,bonus?'看广告领取':'看广告获取提示',()=>a.invoke(()=>{a.closeModal();if(bonus)controls.bonus?.();else controls.hint();},true,true),active,true,watch,{radius:watch.height*.48},true);
    if(bonus)s.value('WatchCopy','看广告领取','看广告获取提示',cr(298,1016,372,72),cr(683,1010,16,78),51,'#FFF8DB');
    s.button('DeclineReward',decline,bonus?'直接下一关':'继续思考',()=>a.invoke(()=>{a.closeModal();if(bonus)controls.next();},true,true),active,true,decline,{radius:decline.height*.48},true);
    if(bonus){s.value('DeclineCopy','直接下一关','继续思考',cr(298,1146,274,61),cr(216,1148,14,58),49);s.value('HintReuseNote','关卡成绩已保留，可直接下一关。','已获得的同一步提示可免费再看。',cr(210,1242,453,40),cr(186,1239,15,41),28,'#214E25',content);}
}

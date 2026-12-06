import { BlockInputEvents, Button, Graphics, Mask, Node, ScrollView, UITransform, Vec2 } from 'cc';
import type { WorldV4HUDFrame, WorldV4HUDActions } from '../v4/WorldV4HUD';
import { v4Button, v4Color, v4Node, v4Plate, v4Text } from '../v4/WorldV4UIArt';
import { referenceLayout, referenceSlice, type ReferenceBoard, type ReferenceRect } from '../../ui/UIReferenceAtlas';
import { roundedReferencePolygon, type ReferenceAlphaShape } from '../../ui/ReferenceAlphaSpec';
import { viewportFor } from '../../ui/Responsive';
import { lifeArt, lifePanelView } from './LifeV61Layout';
import { LIFE_ITEMS } from './LifeContent';
import { getLifeObjective } from './LifeCore';
import { HARVEST_REFERENCE_MASKS } from './LifeReferenceMasks';

const INK='#153F0A';
const P={
    back:{x:20,y:153,width:78,height:78},title:{x:158,y:87,width:451,height:165},
    wallet:{x:605,y:174,width:243,height:64},card:{x:15,y:707,width:824,height:975},
    item:{x:41,y:767,width:354,height:277},itemTitle:{x:406,y:763,width:387,height:168},
    prescription:{x:411,y:956,width:357,height:79},
    fact0:{x:64,y:1057,width:723,height:81},fact1:{x:64,y:1140,width:723,height:82},fact2:{x:64,y:1224,width:723,height:81},
    price:{x:61,y:1317,width:732,height:106},buy:{x:62,y:1437,width:731,height:124},
    information:{x:245,y:1575,width:363,height:76},nav:{x:21,y:1695,width:814,height:148},
} satisfies Record<string,ReferenceRect>;
// The current upload moved the header above the shopkeeper. Keep its leaves
// with the wooden sign, instead of cutting a square of canopy around it.
const PHARMACY_TITLE_EDGE=[[159,160],[166,142],[182,129],[201,124],[205,111],[216,100],[232,100],[239,92],[251,89],[265,95],[270,108],[281,107],[288,98],[303,97],[321,104],[342,115],[359,122],[494,123],[495,107],[503,98],[517,101],[532,113],[542,113],[553,109],[558,116],[559,130],[577,136],[591,150],[602,170],[605,188],[600,210],[587,230],[567,244],[202,246],[182,237],[168,221],[161,203]] as const;
const H={title:{x:51,y:137,width:747,height:140},instructions:{x:102,y:280,width:646,height:83},
    confirm:{x:17,y:1438,width:820,height:340},summary:{x:79,y:1471,width:697,height:72},
    undo:{x:55,y:1631,width:271,height:99},accept:{x:342,y:1624,width:461,height:114},
} satisfies Record<string,ReferenceRect>;
// The latest board's flat lower gold line occupies row 1774 through x760.
// Keep that painted row; the earlier long diagonal cut removed it at centre.
const HARVEST_CONFIRMATION_EDGE=HARVEST_REFERENCE_MASKS.confirmation_card.flatMap(([x,y])=>
    x===780&&y===1773.5?[[780,1774],[771,1775],[90,1775]] as const:
    x===77&&y===1774.5?[[77,1775]] as const:[[x,y]] as const);

/** Cut the backdrop around each independent component, so hiding/replacing a
 * component never leaves a second baked copy underneath it. */
function subtract(base:ReferenceRect,cuts:ReferenceRect[]):ReferenceRect[]{
    let regions=[base];
    for(const cut of cuts){const next:ReferenceRect[]=[];
        for(const r of regions){const x=Math.max(r.x,cut.x),y=Math.max(r.y,cut.y),right=Math.min(r.x+r.width,cut.x+cut.width),bottom=Math.min(r.y+r.height,cut.y+cut.height);
            if(x>=right||y>=bottom){next.push(r);continue;}
            if(y>r.y)next.push({x:r.x,y:r.y,width:r.width,height:y-r.y});
            if(bottom<r.y+r.height)next.push({x:r.x,y:bottom,width:r.width,height:r.y+r.height-bottom});
            if(x>r.x)next.push({x:r.x,y,width:x-r.x,height:bottom-y});
            if(right<r.x+r.width)next.push({x:right,y,width:r.x+r.width-right,height:bottom-y});
        }regions=next;
    }return regions;
}
function bind(node:Node,callback:()=>void,enabled=true):Node {
    const b=node.addComponent(Button);b.transition=Button.Transition.NONE;b.interactable=enabled;
    node.addComponent(BlockInputEvents);node.on(Button.EventType.CLICK,()=>{if(b.interactable)callback();});return node;
}

/** Pixel-coordinate implementations of the user's latest approved 10 and 14.
 * Native state controls which source slices can truthfully be displayed. */
export function buildLifeReferencePanel(parent:Node,f:WorldV4HUDFrame,actions:WorldV4HUDActions):boolean{
    if(!f.lifeView||!['shop','harvest'].includes(f.panel))return false;
    const life=f.lifeView.life,view=lifePanelView(parent.parent||parent),v=viewportFor(parent),l=referenceLayout(v,852,1846);
    const page=v4Node(parent,'V61Page-'+f.panel,l.x(426),l.y(923),852,1846);page.setScale(l.scale,l.scale,1);
    const board:ReferenceBoard=f.panel==='shop'?'reference-pharmacy':'reference-harvest';
    const pos=(r:ReferenceRect)=>({x:r.x+r.width/2-426,y:923-r.y-r.height/2});
    const piece=(p:Node,name:string,r:ReferenceRect,source=r,offsetY=0,alpha?:ReferenceAlphaShape)=>{const at=pos(r);return referenceSlice(p,board,source,at.x,at.y+offsetY,r.width,r.height,{name,alpha,restoreCorners:f.panel==='shop'&&r.x===source.x&&r.y===source.y&&r.width===source.width&&r.height===source.height});};
    const rounded=(p:Node,name:string,r:ReferenceRect,offsetY=0,radius=Math.min(r.width,r.height)/2)=>piece(p,name,r,r,offsetY,{radius});
    const act=(id:string)=>{actions.tap?.();actions.action(id);};
    const open=(panel:WorldV4HUDFrame['panel'])=>{actions.tap?.();actions.panel(panel);};
    const redraw=()=>{page.removeFromParent();page.destroy();buildLifeReferencePanel(parent,f,actions);};
    const txt=(p:Node,name:string,value:string,x:number,y:number,w:number,h:number,size:number,bold=true,color=INK,align:0|1|2=1)=>v4Text(p,name,value,x,y,w,h,size,color,bold,align);
    const patch=(p:Node,name:string,r:ReferenceRect,source:ReferenceRect,offsetY=0)=>piece(p,name,r,source,offsetY);
    const backgroundPiece=(p:Node,name:string,r:ReferenceRect,offsetY=0,alpha?:ReferenceAlphaShape,bounds:ReferenceRect={x:0,y:0,width:852,height:1846})=>{const x=Math.max(bounds.x,r.x-.6),y=Math.max(bounds.y,r.y-.6),right=Math.min(bounds.x+bounds.width,r.x+r.width+.6),bottom=Math.min(bounds.y+bounds.height,r.y+r.height+.6),bleed={x,y,width:right-x,height:bottom-y};return piece(p,name,bleed,bleed,offsetY,alpha);};
    if(f.panel==='harvest'){
        piece(page,'PageHeading',H.title,H.title,0,{polygon:HARVEST_REFERENCE_MASKS.title_with_leaves});
        // The approved paper ends inside its source rectangle. Trace that
        // edge without carrying the blue canopy / brown chimney fringe into
        // the live world; source and destination coordinates remain exact.
        const instructionAt=pos(H.instructions),instructions=v4Node(page,'HarvestInstructions',instructionAt.x,instructionAt.y,H.instructions.width,H.instructions.height);
        const instructionArt={x:98,y:279,width:652,height:90},instructionArtAt=pos(instructionArt);
        referenceSlice(instructions,board,instructionArt,instructionArtAt.x-instructionAt.x,instructionArtAt.y-instructionAt.y,instructionArt.width,instructionArt.height,
            {name:'HarvestInstructionsArt',alpha:{polygon:roundedReferencePolygon({x:104,y:282,width:640,height:78},39),shadow:{blur:2,dx:0,dy:3,opacity:.18}}});
        const at=pos(H.confirm),confirm=v4Node(page,'HarvestConfirm',at.x,at.y,H.confirm.width,H.confirm.height);confirm.addComponent(BlockInputEvents);
        // One continuous shadow for the complete paper, behind all independent
        // pieces. Its RGB is a generated warm shade, never the old landscape.
        piece(page,'HarvestConfirmShadow',{x:0,y:1427,width:852,height:369},undefined,0,{polygon:HARVEST_CONFIRMATION_EDGE,shadow:{blur:4,dx:0,dy:4,opacity:.20,only:true}});
        for(const [i,r]of subtract(H.confirm,[H.summary,H.undo,H.accept]).entries())backgroundPiece(page,'HarvestConfirmPaper-'+i,r,0,{polygon:HARVEST_CONFIRMATION_EDGE},H.confirm);
        piece(page,'HarvestSummaryOriginal',H.summary);
        const harvest=life.v61?.firstHarvest,done=harvest?.status==='confirmed',allocations=(done?harvest?.committed:harvest?.pending)||[],counts={bowl:0,supply:0,seedbed:0};
        for(const allocation of allocations){if(allocation&&allocation in counts)counts[allocation as keyof typeof counts]++;}
        const labels={bowl:'米粒',supply:'货筐',seedbed:'新田'},summary=Object.entries(counts).filter(([,n])=>n).map(([id,n])=>labels[id as keyof typeof labels]+n+'份').join(' · ');
        // Empty paper from between the lettering and its rule keeps the actual
        // allocation readable without ever retaining the sample's baked 1+1.
        if(done||counts.bowl!==1||counts.supply!==1){
            patch(page,'HarvestSummaryPaper',H.summary,{x:85,y:1547,width:680,height:10});
            const sumAt=pos(H.summary);txt(page,'HarvestAllocationSummary',(done?'已分配：':'待确认：')+(summary||'请选择鲜菜的去处'),sumAt.x,sumAt.y,H.summary.width,H.summary.height,53);
        }
        // Both rectangles lie wholly inside the confirmation paper. A full
        // original tile under each action keeps the paper and soft rim intact
        // when the foreground PNG is sampled at a fractional screen position.
        for(const [name,r]of [['HarvestUndoPaperCorners',H.undo],['HarvestAcceptPaperCorners',H.accept]] as const)
            piece(page,name,r);
        const undo=piece(page,'life:harvest-undo',H.undo,H.undo,0,{radius:H.undo.height/2,originalBackdrop:true});bind(undo,()=>act('life:harvest-undo'),!done);
        const accept=piece(page,'life:harvest-confirm',H.accept,H.accept,0,{radius:H.accept.height/2,originalBackdrop:true});bind(accept,()=>act('life:harvest-confirm'),!done&&allocations.length===2&&allocations.every(Boolean));
        if(done){patch(page,'HarvestDoneButtonPaper',{x:377,y:1650,width:393,height:58},{x:373,y:1649,width:20,height:58});const at=pos(H.accept);txt(page,'HarvestConfirmed','分配已确认',at.x,at.y,H.accept.width-30,70,47,true,'#FFF8DF');}
        return true;
    }
    const shield=v4Node(page,'PageShield',0,0,v.width/l.scale,v.height/l.scale);shield.addComponent(BlockInputEvents);
    for(const [i,r] of subtract({x:0,y:0,width:852,height:1846},[P.back,P.title,P.wallet,P.card,P.nav]).entries())backgroundPiece(page,'PharmacyBackdrop-'+i,r);
    bind(rounded(page,'CloseLifePanel',P.back),()=>open('none'));
    piece(page,'PageHeading',P.title,P.title,0,{polygon:PHARMACY_TITLE_EDGE});
    rounded(page,'Wallet',P.wallet);
    // Preserve the source coin and lettering; only its numerical slot changes.
    if(f.coins!==180){patch(page,'WalletNumberPaper',{x:762,y:185,width:69,height:42},{x:755,y:185,width:5,height:42});
        const number=pos({x:761,y:185,width:72,height:42});txt(page,'WalletValue',String(f.coins),number.x,number.y,72,42,37);}
    const o=getLifeObjective(life),focus=o?.step.operation.type==='buy'?o.step.operation.itemId:'medicine';
    const defs=LIFE_ITEMS.filter(item=>item.price>0),d=defs.find(item=>item.id===view.shopItem)||defs.find(item=>item.id===focus)||defs[0];
    const medicine=d.id==='medicine',prescription=!d.requiresPrescription||life.prescriptions.includes(d.requiresPrescription);
    const viewport=v4Node(page,'PageScroll',0,923-P.card.y-P.card.height/2,852,P.card.height);viewport.addComponent(Mask);
    const sv=viewport.addComponent(ScrollView);sv.horizontal=false;sv.vertical=true;sv.elastic=false;sv.inertia=true;
    const content=v4Node(viewport,'ScrollableContent',0,P.card.height/2,852,1600);content.getComponent(UITransform)!.setAnchorPoint(.5,1);sv.content=content;
    const offset=P.card.y-923,inner=[P.item,P.itemTitle,P.prescription,P.fact0,P.fact1,P.fact2,P.price,P.buy,P.information];
    const card=v4Node(content,'ShopPurchaseCard',P.card.x+P.card.width/2-426,-P.card.height/2,P.card.width,P.card.height);
    for(const [i,r] of subtract(P.card,inner).entries())backgroundPiece(content,'PurchasePaper-'+i,r,offset,{polygon:roundedReferencePolygon(P.card,80)},P.card);
    const item=piece(content,'PurchaseItem',P.item,P.item,offset),title=piece(content,'PurchaseItemTitle',P.itemTitle,P.itemTitle,offset);
    if(!medicine){item.active=false;title.active=false;patch(content,'OtherItemPaper',{x:38,y:748,width:760,height:300},{x:401,y:1040,width:360,height:10},offset);const at=pos(P.item);lifeArt(content,'item',d.id,at.x,at.y+offset,290);const a=pos(P.itemTitle);txt(content,'Title',d.name,a.x,a.y+offset,380,170,54);}
    const badge=rounded(content,'Prescription',P.prescription,offset);
    if(!prescription||!d.requiresPrescription){patch(content,'PrescriptionPaper',{x:430,y:966,width:316,height:58},{x:493,y:970,width:6,height:50},offset);const at=pos(P.prescription);txt(content,'PrescriptionStatus',prescription?'园区物资':'先取得处方',at.x,at.y+offset,300,57,41);}
    for(const [i,r] of [P.fact0,P.fact1,P.fact2].entries())rounded(content,'PurchaseFact-'+i,r,offset);
    if(!medicine){patch(content,'UsagePaper',{x:192,y:1074,width:556,height:50},{x:655,y:1080,width:60,height:35},offset);const at=pos(P.fact0);txt(content,'Usage','用于园区建设与照护',at.x+70,at.y+offset,550,55,37);}
    rounded(content,'Price',P.price,offset);
    if(d.price!==24){patch(content,'PriceNumberPaper',{x:337,y:1340,width:103,height:62},{x:643,y:1340,width:22,height:62},offset);const at=pos(P.price);txt(content,'PriceAmount',String(d.price),at.x-37,at.y+offset,105,68,54);}
    const walk=f.cards?.find(c=>c.id==='shop-'+d.id)?.action?.label==='去店里购买';
    const claimed=!!d.requiresPrescription&&(life.animals[d.requiresPrescription].treatmentStage>0||(life.inventory[d.id]||0)>0);
    const label=!prescription?'先请林医生检查':claimed?(life.inventory[d.id]||0)>0?'护理包已领取':'按记录观察复查':f.coins<d.price?'金币不足':walk?'前往店里购买':'购买1份 · '+d.price+'金币';
    const buy=rounded(content,'life:buy:'+d.id,P.buy,offset);bind(buy,()=>act('life:buy:'+d.id),prescription&&!claimed&&f.coins>=d.price);
    if(label!=='购买1份 · 24金币'){patch(content,'PurchaseLabelPaper',{x:178,y:1461,width:501,height:74},{x:119,y:1461,width:22,height:74},offset);const at=pos(P.buy);txt(content,'PurchaseActionLabel',label,at.x,at.y+offset,650,82,48,true,'#FFF6DF');}
    bind(rounded(content,'ShopItemInformation',P.information,offset),()=>{view.shopInfo=true;redraw();});
    // Additional goods remain a real scroll continuation below the approved
    // first viewport, not extra buttons added over the reference composition.
    txt(content,'OtherGoods','选购其他物资',0,-1040,760,60,42);
    defs.forEach((item,i)=>{const col=i%3,row=Math.floor(i/3),n=v4Plate(content,'ShopSelect-'+item.id,(col-1)*262,-1175-row*230,248,216,'paper',25);lifeArt(n,'item',item.id,0,33,137);txt(n,'ItemName',item.name.replace('米粒的',''),0,-50,228,48,26);txt(n,'Cost',item.price+'金币',0,-88,228,37,28);bind(n,()=>{view.shopItem=item.id;view.shopInfo=false;redraw();});});
    const creditY=-(1265+Math.ceil(defs.length/3)*230);v4Button(content,'life:credit','向药房申请应急记账',0,creditY,730,84,()=>act('life:credit'),{surface:'paper',size:35});content.getComponent(UITransform)!.setContentSize(852,-creditY+70);
    const nav=rounded(page,'LifeNavigation',P.nav);
    for(const [i,id] of ['life','care','homestead','inventory'].entries()){const n=v4Node(nav,'Tab-'+id,-P.nav.width/2+(i+.5)*P.nav.width/4,0,P.nav.width/4,P.nav.height);bind(n,()=>open(id as WorldV4HUDFrame['panel']));}
    if(view.shopInfo){const overlay=v4Node(page,'ShopItemInformationOverlay',0,0,852,1846);overlay.addComponent(BlockInputEvents);const g=overlay.addComponent(Graphics);g.fillColor=v4Color('#143516',175);g.rect(-426,-923,852,1846);g.fill();
        const info=v4Plate(overlay,'ShopItemDescription',0,0,770,590,'paper',50);txt(info,'InformationTitle','物品说明',0,225,710,70,50);lifeArt(info,'item',d.id,-260,105,150);txt(info,'ItemName',d.name,70,115,500,120,43);txt(info,'Copy',d.description,0,-30,680,176,37,false,INK,0);txt(info,'InventoryCount','背包现有 '+(life.inventory[d.id]||0)+' 份',0,-151,680,60,35);v4Button(info,'CloseShopItemInformation','我知道了',0,-232,680,85,()=>{view.shopInfo=false;redraw();},{surface:'green',size:38});}
    return true;
}

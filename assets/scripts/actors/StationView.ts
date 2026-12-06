import { Button, Color, Graphics, Node, Sprite, UITransform, tween, Tween } from 'cc';
import type { Frame, Mission, TransitEvents } from '../contracts/Presentation';
import type { State } from '../contracts/Rescue';
import { caption, group, hit } from '../ui/LockedUI';
import { art, center, facility, fit, ink, names, plaque, place, remove, ring, shadow, type Point, type Rect } from './StationArt';
import { driveRoute, layoutFor, paintGround, paintTravelLane, type Layout } from './StationGround';
import { sizes } from './StationSizes';
import { getClosedGates } from '../gameplay/core/rules';
import { viewportFor, watchViewport } from '../ui/Responsive';
import { uiV61Art, V61_ART_SIZES, type V61Art } from '../ui/UIV61Assets';
import { referenceLayout, referenceSlice, referencePageGate, type ReferenceRect } from '../ui/UIReferenceAtlas';
import { puzzleReferenceCanvas } from '../ui/CampaignReferenceLayout';
import { cutRemainder, cr, campaignRoundContour } from '../ui/CampaignReferenceSurface';
import { v4Color, v4Icon, v4Node, v4Plate, v4Text } from '../world/v4/WorldV4UIArt';

export type StationCosmeticPalette = Partial<Record<'vehicle'|'platform'|'cheer'|'frame',{bodyColor:string;accentColor:string;effect?:string}>>;
export interface StationViewportInsets {top:number;bottom:number}

type VisualFrame = Frame & { phase?:TransitEvents[number]['type'] };
type Car = State['vehicles'][number];
type Actor = { node:Node; rect:Rect };
type Motion = { stop?:()=>void };
const cream='#FFF3D0';
const badgeOffsets:Record<string,Point>={cold:[40,183],water:[38,170],tall:[41,225],bus:[46,187]};
// Independent alpha sprites redrawn from the latest approved play screen.
// The source atlas contains no state, controls, numbers or capacity labels.
const referenceActors={
    rabbit:cr(88,48,278,345),
    penguin:cr(510,88,311,314),
    monkey:cr(903,79,406,318),
    garage:cr(1349,53,409,334),
    'bus-green':cr(24,501,397,316),
    cold:cr(470,487,391,331),
    'bus-cream':cr(912,499,394,319),
    water:cr(1356,504,395,309),
} as const;
type ReferenceActor=keyof typeof referenceActors;
const queuePortraits:Partial<Record<string,V61Art>>={rabbit:'r6-queue-rabbit',penguin:'r6-queue-penguin',monkey:'r6-queue-monkey'};
// Visible alpha >= 128 bounds in the untouched imagegen RGBA outputs. Fitting
// these bounds preserves the source portraits' relative size and smooth edge.
const queuePortraitBounds:Partial<Record<V61Art,readonly[number,number,number,number]>>={
    'r6-queue-rabbit':[215,42,803,1177],'r6-queue-penguin':[133,213,985,883],'r6-queue-monkey':[44,161,1168,961],
};
// The remaining queue animals use the existing station cutouts. Measure the
// same alpha threshold so their transparent margin cannot change visible size.
const queueActorBounds:Record<string,readonly[number,number,number,number]>={
    fox:[1,0,244,228],giraffe:[1,1,119,238],elephant:[0,1,245,223],otter:[1,0,245,156],
};
function queueAnimalBounds(species:string):readonly[number,number,number,number]{
    const portrait=queuePortraits[species],bounds=portrait?queuePortraitBounds[portrait]:queueActorBounds[species];
    const size=sizes['actor-'+species];return bounds||[0,0,size[0],size[1]];
}
function queueWritableRect(q:ReferenceRect):ReferenceRect{
    return cr(q.x+q.width*.273,q.y+9,q.width*.688,q.height-21);
}
function referenceActor(parent:Node,name:string,key:ReferenceActor,x:number,y:number,w:number,h:number):Node{
    const n=referenceSlice(parent,'campaign-reference-actors',referenceActors[key],(x+w/2)/3-180,320-(y+h/2)/3,w/3,h/3,{name});
    referencePageGate(n,'campaign-reference-actors',{local:true});return n;
}
function fitReferenceActor(key:ReferenceActor,x:number,bottom:number,w:number,h:number):Rect{
    const r=referenceActors[key],scale=Math.min(w/r.width,h/r.height),width=r.width*scale,height=r.height*scale;
    return[x-width/2,bottom-height,width,height];
}

export class StationView {
    private scene?: Node;
    private backdrop?:Node;
    private foreground?: Node;
    private mission?: Mission;
    private layout!:Layout;
    private cars=new Map<string,Actor>();
    private riders=new Map<string,Actor>();
    private motion?:Motion;
    private cheerMotion?:Tween<{t:number}>;
    private cosmetics:StationCosmeticPalette={};
    private insets:StationViewportInsets={top:140,bottom:206};
    private contentTop=40;
    private contentBottom=1080;
    private disposed=false;
    private reference?:ReturnType<typeof puzzleReferenceCanvas>;

    constructor(private readonly root:Node,private readonly selectVehicle?:(id:string)=>void){}

    /** Visual-only equipped palette; no capacity, facility, route or reward data is changed. */
    setCosmetics(palette:StationCosmeticPalette={}):void {
        const next:StationCosmeticPalette={};
        for(const key of ['vehicle','platform','cheer','frame'] as const){const value=palette[key];if(value&&/^#[0-9a-f]{6}$/i.test(value.bodyColor)&&/^#[0-9a-f]{6}$/i.test(value.accentColor))next[key]={...value};}
        if(JSON.stringify(next)!==JSON.stringify(this.cosmetics)){this.cosmetics=next;this.mission=undefined;}
    }
    setViewport(insets:StationViewportInsets):void {if(Number.isFinite(insets.top)&&Number.isFinite(insets.bottom)&&insets.top>=0&&insets.bottom>=0){this.insets={...insets};this.fitScene();}}
    setReferenceBoard(index:number,collapsed=false):void {
        const next=puzzleReferenceCanvas(index,collapsed);
        if(this.reference?.board===next.board)return;
        this.reference=next;this.mission=undefined;remove(this.backdrop);this.backdrop=undefined;
    }
    private fitScene():void {
        if(!this.scene?.isValid)return;
        if(this.reference){
            const v=viewportFor(this.root),r=this.reference,l=referenceLayout(v,r.width,r.height),factor=r.queue.width/1020,scale=3*factor*l.scale;
            this.scene.setScale(scale,scale,1);this.scene.setPosition(l.x(r.queue.x+r.queue.width/2),l.y(r.queue.y+r.queue.height/2)-(320-172/3)*scale,0);
            if(this.backdrop?.isValid){this.backdrop.setPosition(l.left,l.top,0);this.backdrop.setScale(l.scale,l.scale,1);}
            return;
        }
        const v=viewportFor(this.root),top=Math.min(v.top,v.safeTop)-this.insets.top,bottom=Math.max(v.bottom,v.safeBottom)+this.insets.bottom;
        const sourceTop=320-this.contentTop/3,sourceBottom=320-this.contentBottom/3;
        const scale=Math.min((Math.min(v.right,v.safeRight)-Math.max(v.left,v.safeLeft))/360,Math.max(80,top-bottom)/(sourceTop-sourceBottom),1.16);
        this.scene.setScale(scale,scale,1);this.scene.setPosition((v.safeLeft+v.safeRight)/2,(top+bottom)/2-(sourceTop+sourceBottom)*scale/2,0);
        if(this.backdrop?.isValid){
            // One continuous scene, uniformly cropped. Anchor its blank gate sign
            // to the native label while filling all screen edges, including capsule space.
            const signY=this.scene.position.y+(320-(354+27.5)/3)*scale,signFraction=.382;
            const h=Math.max(v.width*1248/576,(v.top-signY)/signFraction,(signY-v.bottom)/(1-signFraction));
            this.backdrop.setPosition((v.left+v.right)/2,signY+(signFraction-.5)*h,0);
            this.backdrop.getComponent(UITransform)!.setContentSize(h*576/1248,h);
        }
    }

    render(frame:VisualFrame):void {
        this.cancel();this.show(frame);
    }
    destroy():void {
        this.disposed=true;this.cancel();remove(this.scene);remove(this.backdrop);this.cars.clear();this.riders.clear();
    }
    private cancel():void {const m=this.motion;this.motion=undefined;m?.stop?.();this.cheerMotion?.stop();this.cheerMotion=undefined;}

    private show(f:VisualFrame):void {
        if(this.disposed||!this.root.isValid)return;
        if(this.mission!==f.mission){
            remove(this.scene);this.foreground=undefined;this.mission=f.mission;
            if(!this.backdrop?.isValid)this.createBackdrop();
            this.scene=group(this.root,'StationView');
            // Keep graph nodes and every vehicle ID; only their presentation coordinates change.
            // A shared source canvas puts the queue above the gate, then bays, then garages.
            const reference=this.reference,factor=reference?reference.queue.width/1020:1,ys=f.mission.level.nodes.map(id=>f.mission.positions[id][1]),minY=Math.min(...ys),maxY=Math.max(...ys);
            this.contentBottom=reference?172+(reference.cardsTop-reference.queue.y-reference.queue.height/2-14)/factor:1080;
            this.layout={twin:false,points:new Map(f.mission.level.nodes.map(id=>{
                const [u,v]=f.mission.positions[id];
                if(reference){
                    const margin=f.mission.level.vehicles.length>3?74:104;
                    let targetX=Math.max(margin,Math.min(reference.width-margin,reference.width/2+(u-.5)*reference.width*1.02));
                    const worldTop=reference.queue.y+reference.queue.height+218,worldBottom=reference.cardsTop-82;
                    let targetY=worldTop+(v-minY)/Math.max(.01,maxY-minY)*(worldBottom-worldTop);
                    if(f.mission.level.stops.length===1&&id===f.mission.level.stops[0]){targetX=reference.board==='reference-38'?461:reference.board==='reference-37'?426.5:430.5;targetY=reference.board==='reference-38'?882.5:reference.board==='reference-37'?911:901;}
                    return[id,[540+(targetX-reference.queue.x-reference.queue.width/2)/factor,172+(targetY-reference.queue.y-reference.queue.height/2)/factor] as Point];
                }
                return [id,[Math.round(40+1000*u),Math.round(418+588*v)] as Point];
            }))};
            paintGround(this.scene,f.mission.level,this.layout);
            remove(this.scene.getChildByName('Courtyard'));
            remove(this.scene.getChildByName('ExitGate'));
            if(reference)this.drawReferenceGround(f);
            const [exitX,exitY]=this.layout.points.get(f.mission.level.exit)!;
            // The approved gate inscription is part of the immutable scenery.
            // Non-reference boards still use the independent old sign label.
            if(!reference)caption(this.scene,'ParkEntrance','归园入口',exitX-125,354,250,55,38,{bold:true,color:'#214E25'});
            const garages=group(this.scene,'Garages');
            f.mission.level.vehicles.forEach((vehicle,index)=>{
                const [gx,gy]=this.layout.points.get(vehicle.start)!,count=f.mission.level.vehicles.length;
                const width=reference?(count<=3?Math.min(270,reference.width/count*.94)/factor:reference.width/count*.89/factor):(count===1?340:count===2?300:count===3?270:220),height=reference?width*1.04:width*1402/1122,floor=gy+Math.min(146,this.contentBottom-gy-8);
                if(reference)referenceActor(garages,'Garage-'+vehicle.id,'garage',gx-width/2,floor-height,width,height);
                else{const garage=uiV61Art(garages,'campaign-garage',gx/3-180,320-(floor-height/2)/3,width/3,height/3);garage.name='Garage-'+vehicle.id;}
                caption(garages,'GarageNumber-'+vehicle.id,reference&&count<=3?String.fromCharCode(65+index):String(index+1)+'号',gx-57,floor-height+height*(reference ? .255 : .257)-22,114,44,34,{bold:true,color:'#214E25'});
            });
            this.contentTop=40;
            this.drawPlatformTheme(this.scene,f);
            watchViewport(this.scene,()=>this.fitScene());
        }
        remove(this.foreground);this.cars.clear();this.riders.clear();
        // Vehicles stays a direct child so touch/replay can locate the same body by ID.
        const vehicles=this.scene!.getChildByName('Vehicles');remove(vehicles);
        const fg=this.foreground=group(this.scene!,'StationState');
        this.drawGates(f,fg);
        const bodies=group(this.scene!,'Vehicles');
        const ordered=f.state.vehicles.filter(c=>c.node!==null).slice().sort((a,b)=>
            this.layout.points.get(a.node!)![1]-this.layout.points.get(b.node!)![1]);
        for(const car of ordered)this.drawCar(f,car,bodies);
        this.drawPen(f,fg);
        if(f.state.status==='won')this.drawCelebration(fg);
        // Queue is in front of the roads; while boarding raise the chosen actor over vehicles.
        fg.setSiblingIndex(this.scene!.children.length-1);
    }

    private createBackdrop():void {
        const ref=this.reference;
        if(!ref){this.backdrop=uiV61Art(this.root,'campaign-station-scenery',0,0,360,780);this.backdrop.name='ReferenceStationScenery';this.backdrop.setSiblingIndex(0);return;}
        const n=this.backdrop=v4Node(this.root,'ReferenceStationScenery',0,0,ref.width,ref.height);n.getComponent(UITransform)!.setAnchorPoint(0,1);n.setSiblingIndex(0);
        const margin=n.addComponent(Graphics);margin.fillColor=new Color().fromHEX('#214C32');margin.rect(-ref.width,-ref.height*2,ref.width*3,ref.height*3);margin.fill();
        // Only removed areas use the clean generated plate. Every unobscured
        // forest/gate/path pixel comes from this page's approved original.
        uiV61Art(n,'campaign-reference-scenery',ref.width/2,-ref.height/2,ref.width,ref.height);
        const collapsed=ref.board==='reference-38',linked=ref.board==='reference-31';
        const title=collapsed?cr(92,127,770,133):linked?cr(78,121,708,125):ref.board==='reference-37'?cr(91,121,700,131):cr(88,121,709,127);
        const status=collapsed?cr(252,234,409,63):ref.board==='reference-37'?cr(233,229,390,60):cr(234,224,397,65);
        const arrows=[cr(ref.width*.47,collapsed?675:708,ref.width*.075,117),cr(ref.width*.47,collapsed?960:977,ref.width*.075,97),
            cr(ref.width*.19,collapsed?901:908,ref.width*.12,86),cr(ref.width*.69,collapsed?901:908,ref.width*.12,86)];
        // The fixed UI already restores its original source below live text.
        // Keep that backdrop continuous instead of cutting and rejoining the
        // same pixels at every button edge; otherwise fractional quad coverage
        // exposes the different clean-scene plate as horizontal/vertical lines.
        // Only content that can move or disappear is removed from this layer.
        const holes=[
            collapsed?cr(282,803,358,159):ref.board==='reference-37'?cr(260,832,333,158):cr(266,821,329,160),
            ...arrows,
            cr(0,collapsed?1010:1043,ref.width,(collapsed?1350:linked?1395:1450)-(collapsed?1010:1043)),
            ...(linked?[cr(19,1403,825,234)]:[])];
        for(const [i,r] of cutRemainder(cr(0,0,ref.width,ref.height),holes).entries())referenceSlice(n,ref.board,r,r.x+r.width/2,-r.y-r.height/2,r.width,r.height,{name:'OriginalEnvironment'+i});
        // Fixed controls keep their complete, same-position source tile below
        // the live alpha art. This retains painted leaves/shadows and avoids
        // splitting their soft edge into two independently sampled masks.
        // These tiles belong only to this static original 2D scenery.
        const controls=collapsed?{Fold:cr(687,1369,207,66),Hint:cr(39,1541,296,99),Undo:cr(345,1541,253,99),Retry:cr(607,1541,290,99)}
            :linked?{Undo:cr(128,1650,269,104),Retry:cr(463,1650,275,104)}
            :ref.board==='reference-37'?{Fold:cr(634,1475,183,61),Hint:cr(35,1678,274,95),Undo:cr(318,1678,232,96),Retry:cr(561,1677,260,98)}
            :{Hint:cr(38,1654,277,100),Undo:cr(326,1652,232,103),Retry:cr(568,1652,260,103)};
        const fixed={...controls,Title:title,Progress:status,Queue:ref.queue,...(linked?{}:{Back:ref.board==='reference-37'?cr(14,147,83,79):cr(17,collapsed?156:147,82,collapsed?78:80)}),
            ...(!collapsed&&!linked?{Feedback:ref.board==='reference-37'?cr(23,1475,807,185):cr(23,1451,820,184)}:{})};
        for(const [name,r] of Object.entries(fixed))referenceSlice(n,ref.board,r,r.x+r.width/2,-r.y-r.height/2,r.width,r.height,{name:'OriginalControlBackground-'+name});
        // Reuse separate original road-arrow crops only when every real edge
        // is exactly the reference's three-garage -> one-bay -> exit graph.
        if(this.mission&&this.referenceRoadsMatch(this.mission.level))arrows.forEach((r,i)=>referenceSlice(n,ref.board,r,r.x+r.width/2,-r.y-r.height/2,r.width,r.height,{name:'OriginalRoadArrow'+i}));
        referencePageGate(n,'campaign-reference-scenery',{local:true});
    }

    private referenceRoadsMatch(level:Mission['level']):boolean {
        const stop=level.stops[0];
        return level.stops.length===1&&level.vehicles.length===3&&level.roads.length===4
            &&level.vehicles.every(v=>level.roads.some(e=>e.from===v.start&&e.to===stop))
            &&level.roads.some(e=>e.from===stop&&e.to===level.exit);
    }

    private drawReferenceGround(f:VisualFrame):void {
        const ref=this.reference!,factor=ref.queue.width/1020,g=this.scene!.getChildByName('Roads')?.getComponent(Graphics);
        // Arrows still derive from the directed mission graph. The reference
        // contributes only the separate stop sign, never baked vehicles/roads.
        if(g){g.clear();g.fillColor=new Color().fromHEX('#FFF0CF');
            for(const edge of this.referenceRoadsMatch(f.mission.level)?[]:f.mission.level.roads){const a=this.layout.points.get(edge.from)!,b=this.layout.points.get(edge.to)!,length=Math.hypot(b[0]-a[0],b[1]-a[1]);if(length<65)continue;
                let dx=(b[0]-a[0])/length,dy=(b[1]-a[1])/length,x=a[0]+(b[0]-a[0])*.48,y=a[1]+(b[1]-a[1])*.48;
                if(f.mission.level.stops.length===1&&edge.to===f.mission.level.stops[0]){x=a[0]+(b[0]-a[0])*.24;y=b[1]+(Math.abs(a[0]-b[0])<20?105:65)/factor;}
                if(f.mission.level.stops.length===1&&edge.from===f.mission.level.stops[0]&&edge.to===f.mission.level.exit){x=b[0];y=b[1]+85/factor;}
                [[39,0],[-3,28],[-3,11],[-39,11],[-39,-11],[-3,-11],[-3,-28]].forEach(([forward,side],i)=>{
                    const px=x+(dx*forward-dy*side)/factor,py=y+(dy*forward+dx*side)/factor;
                    if(i===0)g.moveTo(px,py);else g.lineTo(px,py);
                });g.close();g.fill();
            }
        }
        const source=ref.board==='reference-38'?cr(282,803,358,159):ref.board==='reference-37'?cr(260,832,333,158):cr(266,821,329,160);
        f.mission.level.stops.forEach((id,i)=>{
            remove(this.scene!.getChildByName('Stop-'+id));const [x,y]=this.layout.points.get(id)!,small=f.mission.level.stops.length>1?.68:1,w=source.width*small/factor,h=source.height*small/factor;
            const sign=v4Node(this.scene!,'Stop-'+id,x/3-180,320-y/3,w/3,h/3);
            referenceSlice(sign,ref.board,source,0,0,w/3,h/3,{name:'OriginalStopSign',alpha:{radius:43}});
            if(f.mission.level.stops.length>1){referenceSlice(sign,ref.board,cr(source.x+43,source.y+54,8,64),0,0,w*.72/3,h*.5/3,{name:'StopNumberClear'});caption(sign,'StopNumber','停靠 '+(i+1),540-w*.36,960-h*.25,w*.72,h*.5,49*small/factor,{bold:true,color:'#214E25'});}
        });
    }

    private visualEdge(level:Mission['level'],from:string,to:string):Point[]{
        const a=this.layout.points.get(from)!,b=this.layout.points.get(to)!,ref=this.reference;
        if(ref&&level.stops.length===1&&to===level.stops[0]&&level.vehicles.some(v=>v.start===from)&&Math.abs(a[0]-b[0])>20){
            const scale=1020/ref.queue.width;
            // Presentation follows the approved curved paving. The resolver
            // still owns exactly the same directed from/to graph edge.
            return[[a[0],b[1]+145*scale],[a[0]+(b[0]-a[0])*.24,b[1]+65*scale],b];
        }
        return[b];
    }

    private paintLane(parent:Node,level:Mission['level'],path:readonly string[]):void {
        if(!this.reference){paintTravelLane(parent,this.layout,path);return;}
        const g=ink(parent,'ActiveLane');g.strokeColor=new Color().fromHEX('#F4C77B');g.lineWidth=8;
        for(let i=1;i<path.length;i++){
            let a=this.layout.points.get(path[i-1])!;
            for(const b of this.visualEdge(level,path[i-1],path[i])){
                const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
                for(let at=8;at<length;at+=30){const end=Math.min(at+18,length);g.moveTo(a[0]+(b[0]-a[0])*at/length,a[1]+(b[1]-a[1])*at/length);g.lineTo(a[0]+(b[0]-a[0])*end/length,a[1]+(b[1]-a[1])*end/length);g.stroke();}
                a=b;
            }
        }
    }

    private carRect(f:VisualFrame,c:Car):{key:string;rect:Rect;index:number} {
        const l=f.mission.level,index=l.vehicles.findIndex(v=>v.id===c.id),count=l.vehicles.length;
        const def=l.vehicles[index],kind=def.facilities[0]||'bus';
        const [x,y]=this.layout.points.get(c.node!)!;
        const referenceKey:ReferenceActor|undefined=this.reference?(kind==='bus'?(index===0?'bus-green':'bus-cream'):kind==='cold'?'cold':kind==='water'?'water':undefined):undefined;
        const key=referenceKey?'reference-'+referenceKey:(this.layout.twin?'twin-':'actor-')+kind;
        if(referenceKey){const rect=fitReferenceActor(referenceKey,x,y+Math.min(75,this.contentBottom-y-12),count<=3?274:209,count<=3?230:174);return{key,index,rect};}
        if(this.layout.twin){
            const factor=y>800?1:y>600?.84:.60;
            // Plate cutouts preserve perspective: vehicle depth controls the projected size.
            const front=kind==='cold'||kind==='water';
            const zoom=factor/(front?.84:1);
            return {key,index,rect:fit(key,x,y+8,sizes[key][0]*zoom,sizes[key][1]*zoom)};
        }
        const rect=fit(key,x,y+Math.min(75,this.contentBottom-y-12),count===1?300:count===2?270:count===3?242:190,count===1?218:count===2?180:count===3?163:143);
        return {key,index,rect};
    }

    private drawCar(f:VisualFrame,c:Car,parent:Node):void {
        const {key,index,rect}=this.carRect(f,c);
        const [x,y,w,h]=rect,[cx,cy]=center(rect);
        const car=hit(parent,c.id,x,y,w,h,()=>{if(!f.busy&&f.state.status==='playing')this.selectVehicle?.(c.id);});
        car.getComponent(Button)!.interactable=!f.busy&&f.state.status==='playing';
        this.cars.set(c.id,{node:car,rect});
        // Body children are laid out in a full-page coordinate system centred on the body.
        const localX=540-w/2,localY=960-h/2;
        const g=ink(car,'ContactShadow');
        shadow(g,540,localY+h-8,w);
        const busy=f.busy&&f.activeVehicle===c.id;
        const hinted=f.hintVehicle===c.id && !f.busy && f.state.status==='playing';
        const denied=!f.busy&&f.rejection?.vehicle===c.id;
        if(hinted && this.layout.twin){
            const scale=w/319;
            art(car,'HintGlow','twin-hint',540-170*scale,localY+h-137*scale,360*scale,152*scale);
        }else if(hinted||denied)ring(g,540,localY+h-15,w*(denied?1.15:1.03),Math.min(120,h*.47),hinted);
        const body=key.startsWith('reference-')?referenceActor(car,'Body',key.slice(10) as ReferenceActor,localX,localY,w,h):art(car,'Body',key,localX,localY,w,h),paint=this.cosmetics.vehicle;
        if(paint){const sprite=body.getComponent(Sprite);if(sprite)sprite.color=new Color().fromHEX(paint.bodyColor);const accent=ink(car,'EquippedLiveryAccent');accent.fillColor=new Color().fromHEX(paint.accentColor);accent.roundRect(540-w*.19,localY+h*.69,w*.38,Math.max(7,h*.045),4);accent.fill();}
        const actualFacilities=f.mission.level.vehicles[index].facilities;
        if(!key.startsWith('reference-')||actualFacilities.length>1)this.drawFacilityBadges(car,actualFacilities,localY+16);

        let bx:number,by:number;
        if(this.layout.twin){
            const offset=badgeOffsets[key.slice(5)],factor=w/sizes[key][0];
            bx=localX+offset[0]*factor;by=localY+offset[1]*factor;
            art(car,'Number','twin-digit-'+(index+1),bx-15*factor,by-18*factor,31*factor,37*factor);
        }else if(!this.reference){
            const point=this.layout.points.get(c.node!)!;
            bx=540+point[0]-cx-43;by=960+point[1]-cy+40+(f.mission.level.vehicles.length===1?20:0);
            art(car,'NumberPlate','badge-'+(busy?'busy':denied?'reject':'normal'),bx-43,by-34,85,80);
            caption(car,'Number',String(index+1),bx-30,by-24,60,48,32,{bold:true,color:cream});
        }
        if(busy || c.passengers.length){
            const def=f.mission.level.vehicles[index];
            const seats=c.passengers.reduce((n,id)=>n+f.mission.level.animals.find(a=>a.id===id)!.seats,0);
            const action=f.phase==='parked'?'进站中':f.phase==='departed'?'出站中':'装载中';
            const title=busy?(index+1)+'号车'+action:'已载 '+seats+'/'+def.capacity+' 座';
            const width=busy?270:178;
            plaque(car,'Load',title,540-width/2,localY-52,width,48,busy?29:26);
        }
    }

    private drawFacilityBadges(parent:Node,facilities:readonly string[],y:number):void {
        if(!facilities.length)return;
        const row=group(parent,'ActualFacilities'),w=facilities.length>1?74:86,g=ink(row,'FacilitySymbols');
        facilities.forEach((id,i)=>{
            const x=540+(i-(facilities.length-1)/2)*(w+6),color=id==='cold'?'#518BA6':id==='water'?'#4C9C99':'#927340';
            g.fillColor=new Color().fromHEX('#FFF1CF');g.roundRect(x-w/2,y-28,w,54,13);g.fill();g.strokeColor=new Color().fromHEX(color);g.lineWidth=4;g.roundRect(x-w/2,y-28,w,54,13);g.stroke();
            if(id==='cold'){for(const angle of [0,Math.PI/3,Math.PI*2/3]){const dx=Math.cos(angle)*15,dy=Math.sin(angle)*15;g.moveTo(x-17-dx,y-dy);g.lineTo(x-17+dx,y+dy);g.stroke();}}
            else if(id==='water'){g.moveTo(x-17,y-18);g.lineTo(x-29,y+4);g.lineTo(x-17,y+17);g.lineTo(x-5,y+4);g.close();g.stroke();}
            else{g.moveTo(x-30,y+14);g.lineTo(x-30,y-10);g.lineTo(x-17,y-20);g.lineTo(x-4,y-10);g.lineTo(x-4,y+14);g.stroke();g.moveTo(x-17,y+13);g.lineTo(x-17,y-5);g.stroke();}
            caption(row,'Facility-'+id,{cold:'冷',water:'水',tall:'高'}[id]||id,x+4,y-19,w/2-6,38,28,{bold:true,color});
        });
    }

    private drawGates(f:VisualFrame,parent:Node):void {
        const level=f.mission.level;if(level.ruleVersion!=='p0.2')return;
        const closed=getClosedGates(level,f.state),all=[...(level.roadGates||[]).map(g=>({kind:'road' as const,...g})),...(level.stopGates||[]).map(g=>({kind:'stop' as const,...g}))];
        for(const gate of all){
            const shut=closed.some(g=>g.kind===gate.kind&&(g.kind==='road'&&gate.kind==='road'?g.from===gate.from&&g.to===gate.to:g.kind==='stop'&&gate.kind==='stop'&&g.stop===gate.stop));
            let p:Point,n:Point;
            if(gate.kind==='road'){const a=this.layout.points.get(gate.from)!,b=this.layout.points.get(gate.to)!,length=Math.hypot(b[0]-a[0],b[1]-a[1])||1;p=[a[0]+(b[0]-a[0])*.53,a[1]+(b[1]-a[1])*.53];n=[-(b[1]-a[1])/length,(b[0]-a[0])/length];}
            else{p=this.layout.points.get(gate.stop)!;n=[1,0];}
            const node=group(parent,'Gate-'+gate.kind+'-'+(gate.kind==='road'?gate.from+'-'+gate.to:gate.stop)),g=ink(node,shut?'ClosedBarrier':'OpenBarrier'),[x,y]=p;
            const ax=x-n[0]*59,ay=y-n[1]*59,bx=shut?x+n[0]*59:ax+n[0]*22+n[1]*105,by=shut?y+n[1]*59:ay+n[1]*22-n[0]*105;
            g.strokeColor=new Color().fromHEX('#745D3D');g.lineWidth=19;g.moveTo(ax,ay+18);g.lineTo(ax,ay-14);g.stroke();
            g.strokeColor=new Color().fromHEX(shut?'#D5A25F':'#7CA376');g.lineWidth=15;g.moveTo(ax,ay);g.lineTo(bx,by);g.stroke();
            g.strokeColor=new Color().fromHEX('#FFF0CF');g.lineWidth=8;for(const t of [.2,.5,.8]){const dx=(bx-ax)*.09,dy=(by-ay)*.09;g.moveTo(ax+(bx-ax)*t-dx,ay+(by-ay)*t-dy);g.lineTo(ax+(bx-ax)*t+dx,ay+(by-ay)*t+dy);g.stroke();}
            const ids=gate.requiresDeparted.filter(id=>f.state.vehicles.find(c=>c.id===id)?.node!==null).map(id=>level.vehicles.findIndex(c=>c.id===id)+1);
            plaque(node,'GateStatus',shut?'先让'+ids.join('、')+'号车出站':'通道已开放',x-130,y-75,260,43,26);
        }
    }

    private drawPlatformTheme(parent:Node,f:VisualFrame):void {
        const paint=this.cosmetics.platform;if(!paint)return;const g=ink(parent,'EquippedPlatformTheme');
        for(const id of f.mission.level.stops){const [x,y]=this.layout.points.get(id)!;g.fillColor=new Color().fromHEX(paint.bodyColor+'66');g.roundRect(x-83,y-39,166,81,16);g.fill();g.strokeColor=new Color().fromHEX(paint.accentColor);g.lineWidth=9;g.roundRect(x-86,y-42,172,87,18);g.stroke();}
    }
    private drawCelebration(parent:Node):void {
        if(this.cosmetics.frame){const g=ink(parent,'EquippedMemoryFrame'),p=this.cosmetics.frame;g.strokeColor=new Color().fromHEX(p.bodyColor);g.lineWidth=14;g.roundRect(42,1103,996,344,33);g.stroke();g.strokeColor=new Color().fromHEX(p.accentColor);g.lineWidth=5;g.roundRect(54,1115,972,320,27);g.stroke();}
        if(!this.cosmetics.cheer)return;
        this.cheerMotion?.stop();const p=this.cosmetics.cheer,leaves=group(parent,'EquippedCelebrationLeaves'),draw=ink(leaves,'Petals'),clock={t:0};
        const paint=()=>{if(!leaves.isValid)return;draw.clear();for(let i=0;i<18;i++){const x=75+i*53+Math.sin(i*2.3+clock.t*5)*18,y=570+(i%4)*55+clock.t*550;draw.fillColor=new Color().fromHEX(i%2?p.bodyColor:p.accentColor);draw.ellipse(x,y,5+(i%3)*2,12);draw.fill();}};
        paint();this.cheerMotion=tween(clock).to(1.3,{t:1},{onUpdate:paint}).start();
    }

    private drawPen(f:VisualFrame,p:Node):void {
        const {queue,arrived,status}=f.state;
        const ref=this.reference,factor=ref?ref.queue.width/1020:1;
        const paper=ref?v4Node(p,'QueuePanel',0,320-172/3,340,ref.queue.height/factor/3):v4Plate(p,'QueuePanel',0,320-172/3,340,83,'paper',20);
        if(ref){
            const q=ref.queue,unit=3*factor;
            referenceSlice(paper,ref.board,q,0,0,q.width/unit,q.height/unit,{name:'OriginalQueuePaper',alpha:{polygon:campaignRoundContour(q,50),originalBackdrop:true}});
            // Keep this page's exact frame, 队首 plaque and arrow. Only the
            // interior animal window is replaced by blank paper from ref31;
            // its generous sample has no redraw, labels or animal fragments.
            const fill=queueWritableRect(q),sample=cr(426,315,352,139);
            const points=[[fill.x,fill.y],[fill.x+fill.width-17,fill.y],[fill.x+fill.width-6,fill.y+8],[fill.x+fill.width,fill.y+24],
                [fill.x+fill.width,fill.y+fill.height-20],[fill.x+fill.width-7,fill.y+fill.height-7],[fill.x+fill.width-20,fill.y+fill.height],[fill.x,fill.y+fill.height]];
            const polygon=points.map(([x,y])=>[sample.x+(x-fill.x)*sample.width/fill.width,sample.y+(y-fill.y)*sample.height/fill.height] as const);
            referenceSlice(paper,'reference-31',sample,(fill.x+fill.width/2-q.x-q.width/2)/unit,-(fill.y+fill.height/2-q.y-q.height/2)/unit,fill.width/unit,fill.height/unit,{name:'QueueWritablePaper',alpha:{polygon}});
            referencePageGate(paper,ref.board,{local:true});referencePageGate(paper,'reference-31',{local:true});
        }
        const head=queue.length?f.mission.level.animals.find(a=>a.id===queue[0]):undefined;
        if(!ref||!head)plaque(p,'QueueHead',head?'队首 →':status==='won'?'已归园':'队伍已清空',57,139,188,64,35);
        else{caption(p,'QueueHead','队首',57,139,188,64,35);p.getChildByName('QueueHead')!.active=false;}
        if(!head){
            if(status==='won')this.drawRows(f,p,arrived,[265,65,740,215],160,171,7,false);
            return;
        }
        const rows=queue.length>7?2:1,cols=Math.ceil(queue.length/rows),queueHeight=ref?ref.queue.height/factor:241;
        const defaultArea:Rect=[262,ref?172-queueHeight/2+10:64,747,ref?queueHeight-20:221],badgeSpace=ref?(rows>1?34:42):31,crowded=!!ref&&cols>=5;
        const writable=ref?queueWritableRect(ref.queue):undefined;
        // Preserve the original head plaque/arrow. Dense rows use this board's
        // actual writable window, with five source pixels of side padding.
        const area:Rect=crowded&&ref&&writable?[540+(writable.x+5-ref.queue.x-ref.queue.width/2)/factor,defaultArea[1],(writable.width-10)/factor,defaultArea[3]]:defaultArea;
        const cellWidth=area[2]/cols,animalW=Math.min(169,cellWidth*.91);
        const availableH=Math.min(167,area[3]/rows-(ref?badgeSpace:35));
        // A long queue is a row of equally tall portraits, not equally wide
        // textures. The widest visible silhouette sets the shared height;
        // ears and tails keep their proportions without crossing a neighbour.
        const animalH=crowded?Math.min(availableH,...queue.map(id=>{
            const a=f.mission.level.animals.find(animal=>animal.id===id)!,b=queueAnimalBounds(a.species);
            return animalW*b[3]/b[2];
        })):availableH;
        queue.forEach((id,i)=>{
            const row=Math.floor(i/cols),inRow=Math.min(cols,queue.length-row*cols),column=row%2?inRow-1-i%cols:i%cols;
            const cx=area[0]+area[2]/2+(column-(inRow-1)/2)*area[2]/cols;
            const bottom=area[1]+(row+1)*area[3]/rows-badgeSpace;
            const a=f.mission.level.animals.find(animal=>animal.id===id)!;
            this.drawAnimal(f,p,id,cx,bottom,animalW,animalH,undefined,true,crowded);
            const capHeight=rows>1?12:17,capWidth=Math.min(39,area[2]/cols/3-2);
            const cap=ref?v4Node(p,'QueueCapacity-'+id,cx/3-180,320-(bottom+(rows>1?14:17))/3,capWidth,capHeight):v4Plate(p,'QueueCapacity-'+id,cx/3-180,320-(bottom+(rows>1?14:17))/3,capWidth,capHeight,'paper',capHeight/2);
            if(ref){const source=cr(296,416,107,52);referenceSlice(cap,'reference-38',source,0,0,capWidth,capHeight,{name:'OriginalSeatCapsule',alpha:{radius:25}});
                referenceSlice(cap,'reference-38',cr(307,437,7,13),0,0,capWidth*71/107,capHeight*34/52,{name:'QueueSeatPaper'});
                const label=v4Text(cap,'Seats',a.seats+'座',0,0,capWidth*.82,capHeight*.8,(rows>1?27:35)/3,'#214E25',true,1);label.enableOutline=true;label.outlineColor=v4Color('#FFF9E6');label.outlineWidth=.55;
                referencePageGate(cap,'reference-38',{local:true});
            }else caption(cap,'Seats',a.seats+'座',540-capWidth*1.35,960-capHeight*1.3,capWidth*2.7,capHeight*2.6,rows>1?27:35,{bold:true,color:'#214E25'});
            const facilities=a.requiredFacilities.length,rider=this.riders.get(id)!.rect;
            const fitFacilities=!!ref&&(crowded||facilities>1),facilityGap=6,padding=3;
            const facilitySize=fitFacilities?Math.min((rows>1?12:16)*3,cellWidth*.32,rider[3]*.45,
                (cellWidth-padding*2-facilityGap*(facilities-1))/Math.max(1,facilities)):(rows>1?12:16)*3;
            const facilityWidth=facilities*facilitySize+Math.max(0,facilities-1)*facilityGap;
            const facilityLeft=Math.max(cx-cellWidth/2+padding,Math.min(rider[0]+rider[2]-facilitySize*.65,cx+cellWidth/2-padding-facilityWidth));
            const facilityTop=Math.max(area[1]+row*area[3]/rows+2,rider[1]-facilitySize*.12);
            a.requiredFacilities.forEach((key,j)=>{
                const x=fitFacilities?(facilityLeft+j*(facilitySize+facilityGap)+facilitySize/2)/3-180:cx/3-180+17+j*15;
                const y=fitFacilities?320-(facilityTop+facilitySize/2)/3:320-(bottom-Math.min(95,animalH*.65))/3,size=facilitySize/3;
                if(ref&&key==='cold'){const r=cr(568,321,58,58);referenceSlice(p,'reference-38',r,x,y,size,size,{name:'QueueCold-'+id,alpha:{polygon:[[596,321],[605,329],[615,329],[618,339],[626,350],[619,360],[617,371],[605,372],[596,379],[586,372],[576,371],[575,360],[568,350],[575,339],[577,329],[587,328]]}});}
                else{const icon=v4Icon(p,key==='cold'?'snow':key==='water'?'water':'house',x,y,size,key==='cold'?'#279BDD':'#6F9E32');icon.name='QueueFacility-'+id+'-'+key;}
            });
        });
        // Empty garages retain the same identity so the player can read departures.
        for(const vehicle of f.mission.level.vehicles){
            if(f.state.vehicles.find(car=>car.id===vehicle.id)?.node!==null)continue;
            const [gx,gy]=this.layout.points.get(vehicle.start)!;
            plaque(p,'Departed-'+vehicle.id,'已出发',gx-89,gy-65,178,64,32);
        }
    }

    private drawTwinQueue(f:VisualFrame,p:Node,ids:readonly string[]):void {
        if(ids.length>8){this.drawRows(f,p,ids,[196,1020,802,349],139,149,8,true);return;}
        const front=[306,496,693,875],back=[898,670,471,282];
        ids.forEach((id,i)=>{
            const species=f.mission.level.animals.find(a=>a.id===id)!.species;
            const key='twin-'+(i>=4&&species==='penguin'?'penguin-back':species);
            const [w,h]=sizes[key];
            this.drawAnimal(f,p,id,i<4?front[i]:back[i-4],i<4?1163:1375,w,h,key);
        });
    }

    private drawResidents(f:VisualFrame,p:Node,ids:readonly string[]):void {
        if(ids.length<=3){
            ids.forEach((id,i)=>this.drawAnimal(f,p,id,540+(i-(ids.length-1)/2)*219,1413,172,216));
        }else{
            const n=Math.ceil(ids.length/8);
            for(let row=0;row<n;row++){
                const groupIds=ids.slice(8*row,8*row+8);
                const bottom=n===2?1300+128*row:1200+(row+1)*235/n;
                groupIds.forEach((id,i)=>this.drawAnimal(f,p,id,540+(i-(groupIds.length-1)/2)*114,bottom,103,Math.min(110+row*6,234/n)));
            }
        }
    }

    private drawRows(f:VisualFrame,p:Node,ids:readonly string[],area:Rect,w:number,h:number,maxCols:number,snake:boolean):void {
        const rows=Math.max(1,Math.ceil(ids.length/maxCols)),cols=Math.max(1,Math.ceil(ids.length/rows));
        const [left,top,width,height]=area;
        ids.forEach((id,i)=>{
            const row=Math.floor(i/cols),count=Math.min(cols,ids.length-row*cols);
            const col=snake&&row%2?count-1-i%cols:i%cols;
            this.drawAnimal(f,p,id,left+width/2+(col-(count-1)/2)*width/cols,top+(row+1)*height/rows,
                Math.min(w,width/cols*.96),Math.min(h,height/rows*.98));
        });
    }

    private drawAnimal(f:VisualFrame,p:Node,id:string,x:number,y:number,w:number,h:number,override?:string,queuePortrait=false,fitVisible=false):void {
        const animal=f.mission.level.animals.find(a=>a.id===id)!;
        const portrait=queuePortrait&&this.reference?queuePortraits[animal.species]:undefined;
        const referenceKey=this.reference&&animal.species in referenceActors?animal.species as ReferenceActor:undefined;
        const key=override||'actor-'+animal.species;
        const portraitSize=portrait?V61_ART_SIZES[portrait]:fitVisible?sizes[key]:undefined,bounds=portrait?queuePortraitBounds[portrait]:fitVisible?queueActorBounds[animal.species]:undefined;
        const portraitScale=bounds?Math.min(w/bounds[2],h/bounds[3]):0;
        const rect:Rect=bounds?[x-bounds[2]*portraitScale/2,y-bounds[3]*portraitScale,bounds[2]*portraitScale,bounds[3]*portraitScale]
            :referenceKey?fitReferenceActor(referenceKey,x,y,w,h):fit(key,x,y,w,h);
        const holder=group(p,id);
        const [cx,cy]=center(rect);place(holder,cx,cy);
        if(!portrait)shadow(ink(holder,'Shadow'),540,960+rect[3]/2-2,rect[2]);
        if(portrait&&portraitSize&&bounds){
            const k=portraitScale/3;
            uiV61Art(holder,portrait,-(bounds[0]+bounds[2]/2-portraitSize[0]/2)*k,(bounds[1]+bounds[3]/2-portraitSize[1]/2)*k,portraitSize[0]*k,portraitSize[1]*k);
            referencePageGate(holder,portrait,{local:true});
        }
        else if(portraitSize&&bounds)art(holder,'Portrait',key,540-(bounds[0]+bounds[2]/2)*portraitScale,960-(bounds[1]+bounds[3]/2)*portraitScale,portraitSize[0]*portraitScale,portraitSize[1]*portraitScale);
        else if(referenceKey)referenceActor(holder,'Portrait',referenceKey,540-rect[2]/2,960-rect[3]/2,rect[2],rect[3]);
        else art(holder,'Portrait',key,540-rect[2]/2,960-rect[3]/2,rect[2],rect[3]);
        this.riders.set(id,{node:holder,rect});
    }

    private animate(n:Node,points:readonly Point[],seconds:number,m:Motion,shrink=false):Promise<void> {
        const path:Point[]=[[540+n.position.x*3,960-n.position.y*3],...points];
        const lengths=points.map((_,i)=>Math.hypot(path[i+1][0]-path[i][0],path[i+1][1]-path[i][1]));
        const total=lengths.reduce((a,b)=>a+b,0);
        if(!points.length||!total)return Promise.resolve();
        return new Promise(resolve=>{
            let run:Tween<{t:number}>;
            const val={t:0};
            const finish=()=>{m.stop=undefined;resolve();};
            m.stop=()=>{run.stop();finish();};
            run=tween(val).to(seconds,{t:1},{easing:'sineInOut',onUpdate:()=>{
                if(!n.isValid)return;
                let d=total*val.t,i=0;while(i<lengths.length-1&&d>lengths[i])d-=lengths[i++];
                const frac=lengths[i]?d/lengths[i]:1,a=path[i],b=path[i+1];
                place(n,a[0]+(b[0]-a[0])*frac,a[1]+(b[1]-a[1])*frac-(shrink?Math.sin(Math.PI*val.t)*18:0));
                if(shrink)n.setScale(1-val.t*.5,1-val.t*.5,1);
            }}).call(finish).start();
        });
    }

    async play(previous:VisualFrame,next:VisualFrame,events:TransitEvents):Promise<void> {
        this.cancel();
        if(this.disposed||!this.root.isValid)return;
        if(!events.length){this.show(next);return;}
        const m:Motion={};this.motion=m;
        const queue=[...previous.state.queue],arrived=[...previous.state.arrived];
        const cars=previous.state.vehicles.map(c=>({...c, passengers:[...c.passengers]}));
        const level=next.mission.level;
        let activeLane:readonly string[]=[];
        const view=(vehicle:string,phase:TransitEvents[number]['type']):VisualFrame=>({...next,busy:true,phase,activeVehicle:vehicle,hintVehicle:undefined,rejection:undefined,
            state:{status:'playing',queue,vehicles:cars,arrived}});
        const pace=Math.min(1,2.15/(events.length*.31));
        for(const event of events){
            if(this.motion!==m)return;
            const car=cars.find(c=>c.id===event.vehicle)!;
            const frame=view(car.id,event.type);this.show(frame);
            const actor=this.cars.get(car.id);
            if(event.type==='parked'||event.type==='departed'){
                if(!car.node||!actor)continue;
                const dest=event.type==='parked'?event.stop:level.exit;
                const blocked=new Set(cars.filter(c=>c.id!==car.id&&c.node!==null).map(c=>c.node!));
                const closed=getClosedGates(level,frame.state);
                const roads=level.roads.filter(edge=>!closed.some(g=>g.kind==='road'&&g.from===edge.from&&g.to===edge.to));
                const path=driveRoute({...level,roads},car.node,dest,blocked);
                activeLane=path;
                this.paintLane(this.foreground!,level,path);
                const from=this.layout.points.get(car.node)!,centerPt=center(actor.rect);
                const waypoints=path.slice(1).flatMap((id,i)=>this.visualEdge(level,path[i],id).map((p):Point=>
                    [p[0]+centerPt[0]-from[0],p[1]+centerPt[1]-from[1]]));
                await this.animate(actor.node,waypoints,.32*pace,m);
                if(this.motion!==m)return;
                car.node=event.type==='departed'?null:dest;
            }else if(event.type==='boarded'){
                const original=this.riders.get(event.animal)?.rect;
                queue.shift();
                this.show(frame);
                const target=this.cars.get(car.id);
                if(target && original){
                    const [cx,cy]=center(target.rect),[ox,oy]=center(original);
                    this.paintLane(this.foreground!,level,activeLane);
                    const trail=ink(this.foreground!,'BoardingTrail');
                    for(let i=1;i<=7;i++){
                        const t=i/8,x=ox+(cx-ox)*t,y=oy+(cy-oy)*t;
                        trail.fillColor=new Color().fromHEX('#EBC276');
                        trail.ellipse(x,y,6,8);trail.fill();
                        for(const dx of [-6,0,6]){trail.ellipse(x+dx,y-8,2.5,3);trail.fill();}
                    }
                    const species=level.animals.find(a=>a.id===event.animal)!.species;
                    this.drawAnimal(frame,this.foreground!,event.animal,ox,original[1]+original[3],original[2],original[3],
                        (this.layout.twin?'twin-':'actor-')+species);
                    const rider=this.riders.get(event.animal)!;
                    await this.animate(rider.node,[[cx+70,cy+75],[cx,cy]],.45*pace,m,true);
                }
                if(this.motion!==m)return;
                car.passengers.push(event.animal);
            }else if(event.type==='arrived'){
                // Place each passenger from its own event; the committed snapshot determines the final arrangement.
                arrived.push(event.animal);
                const exit=this.layout.points.get(level.exit)!;
                this.drawAnimal(frame,this.foreground!,event.animal,exit[0],exit[1]+50,81,85);
                const animal=this.riders.get(event.animal)!;
                await this.animate(animal.node,[[exit[0],exit[1]-58]],.18*pace,m,true);
            }
        }
        if(this.motion===m){this.motion=undefined;this.show(next);}
    }
}

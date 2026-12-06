import {BlockInputEvents,Button,Graphics,Mask,Node,ScrollView,UITransform} from 'cc';
import type {WorldV4HUDFrame,WorldV4HUDActions,WorldV4UILayout,WorldV4MapNode} from '../v4/WorldV4HUD';
import {v4Button,v4Color,v4Icon,v4Node,v4Plate,v4Text,type WorldV4Icon} from '../v4/WorldV4UIArt';
import {WORLD_V4_REGIONS} from '../v4/WorldV4Content';
import {V4_MAIN_ROAD,V4_LIFE_ROADS} from '../v4/WorldV4Navigation';
import {getLifeObjective} from './LifeCore';
import {LIFE_REGIONS,type LifePoint} from './LifeLocations';
import {resolveLifeTarget,type LifeLandmark} from './LifeServicePoints';
import {lifePill,lifePortraitWindow,lifeRoundedMask,lifeScenery} from './LifeV61Layout';

interface MapPlace extends LifeLandmark {regionId:string;icon:WorldV4Icon;walkAction:string;source?:WorldV4MapNode}
const INK='#214E25',MUTED='#72623E';
const ICONS:Record<string,WorldV4Icon>={camp:'camp',forest:'leaf',nursery:'house',town:'house',wetland:'water',orchard:'leaf',garden:'flag',canopy:'leaf',cove:'water',beacon:'flag'};
const SHORT:Record<string,string>={'life-clinic':'巡诊点','life-pharmacy':'药房','life-builder':'建材铺'};

/** One continuous projection for the illustrated island. It maps world space
 * into the same seven district locations used to compose the clean scenery.
 * Moving services and road vertices use this projection too: no destination
 * gets a cosmetic, hard-coded pin position independent from its real position. */
export function projectLifeV61MapPoint(p:LifePoint,width:number,height:number):{x:number;y:number}{
    const depth:readonly (readonly [number,number])[]=[[-130,.13],[-88,.247],[-66,.275],[-20,.438],[24,.586],[78,.756],[110,.84]];
    let imageY=depth[0][1];
    if(p.z>=depth[depth.length-1][0])imageY=depth[depth.length-1][1];
    else for(let i=1;i<depth.length;i++){
        const [za,ya]=depth[i-1],[zb,yb]=depth[i];
        if(p.z<=zb){imageY=ya+(yb-ya)*Math.max(0,(p.z-za)/(zb-za));break;}
    }
    return{x:p.x*.0033*width,y:(.5-imageY)*height};
}

/** Native geographical map. Roads, destinations, service relocation, discovery
 * and callbacks all read the same game state; selecting a pin never travels. */
export function drawLifeV61MapPanel(parent:Node,f:WorldV4HUDFrame,l:WorldV4UILayout,actions:WorldV4HUDActions,
    area:{top:number;bottom:number}):void {
    const state=f.lifeView;if(!state)return;
    const root=v4Node(parent,'LifeV61GraphMap',0,0,360,640),life=state.life,w=l.width,x=l.center;
    const places:MapPlace[]=state.landmarks.map(p=>{
        const service=p.id.startsWith('life-'),regionId=service?resolveLifeTarget(life,p.id)?.region||'camp':p.id;
        return {...p,regionId,icon:service?(p.id==='life-clinic'?'paw':p.id==='life-pharmacy'?'box':'hammer'):ICONS[p.id]||'map',walkAction:'life:walk:'+p.id};
    });
    // Retained rescue regions stay navigable if the player currently occupies one.
    const currentNode=f.mapNodes?.find(n=>n.selected),currentRegion=currentNode?.id||WORLD_V4_REGIONS.find(r=>r.name===f.location)?.id;
    if(currentNode&&!places.some(p=>p.id===currentNode.id)){
        const region=WORLD_V4_REGIONS.find(r=>r.id===currentNode.id);
        if(region)places.push({id:region.id,label:region.name,position:{...region.entry},regionId:region.id,discovered:true,available:false,reason:'这里暂时没有接驳点。',icon:ICONS[region.id]||'map',walkAction:currentNode.action?.id||'region:'+region.id,source:currentNode});
    }
    const objective=getLifeObjective(life),target=objective&&resolveLifeTarget(life,objective.step.targetId);
    let selected=places.find(p=>p.id===target?.id)||places.find(p=>p.id===target?.region)||places.find(p=>p.id===currentRegion)||places[0];
    if(!selected)return;
    const detailH=191,serviceH=38,gap=7,viewportBottom=area.bottom+detailH+serviceH+gap*2,viewportH=Math.max(130,area.top-viewportBottom);
    const viewport=v4Node(root,'GraphMapViewport',x,viewportBottom+viewportH/2,w,viewportH);viewport.addComponent(Mask);viewport.addComponent(BlockInputEvents);
    const scrolling=viewport.addComponent(ScrollView);scrolling.horizontal=false;scrolling.vertical=true;scrolling.inertia=true;scrolling.elastic=false;
    const mapW=w-2,mapH=mapW*4/3,content=v4Node(viewport,'GraphMapScrollable',0,viewportH/2,w,mapH);content.getComponent(UITransform)!.setAnchorPoint(.5,1);scrolling.content=content;
    const paper=v4Node(content,'IllustratedParkMap',0,-mapH/2,mapW,mapH);lifeRoundedMask(paper,mapW,mapH,18);
    lifeScenery(paper,'park-map-scenery',0,0,mapW,mapH);
    const terrain=v4Node(paper,'ActualTerrainAndPaths',0,0,mapW,mapH).addComponent(Graphics);
    const toMap=(p:LifePoint)=>projectLifeV61MapPoint(p,mapW,mapH);
    const projectRegion=(p:MapPlace)=>toMap(WORLD_V4_REGIONS.find(r=>r.id===p.regionId)?.center||p.position);
    const stroke=(points:LifePoint[],color:string,width:number,alpha:number)=>{terrain.strokeColor=v4Color(color,alpha);terrain.lineWidth=width;points.forEach((p,i)=>{const q=toMap(p);if(i)terrain.lineTo(q.x,q.y);else terrain.moveTo(q.x,q.y);});terrain.stroke();};
    // Keep actual road geometry as a light guide over the painted island; it is
    // not an opaque schematic and does not paint a second terrain or river.
    for(const road of [V4_MAIN_ROAD,...V4_LIFE_ROADS]){
        const visible=road.filter(p=>p.z>=-110&&p.z<=107&&p.x>=-124&&p.x<=124);if(visible.length<2)continue;
        stroke(visible,'#705D2F',2.2,82);stroke(visible,'#FFF7D3',1.1,145);
    }
    const pinLayer=v4Node(paper,'LandmarkPins',0,0,w,mapH),detail=v4Node(root,'MapSelectedDetails',x,area.bottom+detailH/2,w,detailH),serviceBar=v4Node(root,'ServiceLocationTabs',x,area.bottom+detailH+gap+serviceH/2,w,serviceH);
    const clear=(n:Node)=>{for(const child of [...n.children]){child.removeFromParent();child.destroy();}};
    const invoke=(id:string)=>{actions.tap?.();actions.action(id);};
    const select=(p:MapPlace)=>{actions.tap?.();selected=p;drawPins();drawDetails();drawServices();};
    const basePoint=(p:MapPlace)=>p.id.startsWith('life-')?toMap(p.position):projectRegion(p);
    function landmarkCallout(n:Node,p:MapPlace,chosen:boolean,service=false):Node{
        const width=service?112:99,active=chosen&&p.discovered,color=active?'#3B771C':p.discovered?'#FFF2CC':'#D7D8CD',ink=active?'#FFF7DB':p.discovered?INK:'#62675D';
        const pointer=v4Node(n,'LandmarkPointer',0,0,18,20).addComponent(Graphics);pointer.fillColor=v4Color(color);pointer.strokeColor=v4Color('#FFFCE4');pointer.lineWidth=1.3;
        pointer.moveTo(-7,15);pointer.lineTo(7,15);pointer.lineTo(0,0);pointer.close();pointer.fill();pointer.stroke();
        // Keep the touch area centred on the visible name, with a small vertical
        // margin for fingers. The whole pin also contains the pointer and status
        // badges; using that container as a button covers neighbouring names.
        const target=v4Node(n,'LandmarkTarget-'+p.id,0,30,width,44);
        const tag=v4Plate(target,'LandmarkLabel-'+p.id,0,0,width,31,active?'green':p.discovered?'paper':'quiet',15);
        if(!p.discovered){const plate=tag.addComponent(Graphics);plate.fillColor=v4Color('#D7D8CD',248);plate.strokeColor=v4Color('#FFFEF2');plate.lineWidth=1.5;plate.roundRect(-width/2,-15.5,width,31,15);plate.fill();plate.stroke();}
        v4Icon(tag,p.discovered?p.icon:'lock',-width/2+15,0,18,ink);
        v4Text(tag,'Label',p.label,10,0,width-30,26,p.label.length>5?11:12,ink,true,1);
        return target;
    }
    function drawPins():void {
        clear(pinLayer);
        for(const p of places.filter(p=>!p.id.startsWith('life-'))){
            const pos=projectRegion(p),chosen=p.id===selected.regionId,n=v4Node(pinLayer,'MapPin-'+p.id,pos.x,pos.y,100,92);
            // A selected service replaces its district's overlapping label,
            // but its pointer below is anchored to the actual service position.
            if(!selected.id.startsWith('life-')||!chosen){const target=landmarkCallout(n,p,chosen);target.addComponent(Button);target.on(Button.EventType.CLICK,()=>select(p));}
            if(p.id===currentRegion){const here=v4Plate(n,'YouAreHere',0,-23,87,25,'gold',11);v4Icon(here,'map',-29,0,17,'#805015');v4Text(here,'CurrentRegion','你在这里',9,0,65,23,12,'#805015',true,1);}
            if(target?.region===p.id){const objectiveMark=v4Plate(n,'ObjectiveRegion',42,3,18,18,'green',9);v4Icon(objectiveMark,'flag',0,0,12,'#FFF7DB');}
        }
        if(selected.id.startsWith('life-')){const p=basePoint(selected),marker=v4Node(pinLayer,'SelectedServiceMarker',p.x,p.y,112,52);landmarkCallout(marker,selected,true,true);}
        const location=v4Plate(pinLayer,'MapCurrentLocation',0,-mapH/2+18,w-98,25,'paper',12);v4Text(location,'LocationLabel','当前位置：'+f.location,0,0,w-116,23,12,INK,true,1);
    }
    function drawDetails():void {
        clear(detail);const sheet=v4Plate(detail,'SelectedDestination',0,0,w,detailH,'paper',22);sheet.addComponent(BlockInputEvents);
        const service=selected.id.startsWith('life-'),npc=state!.visits.find(n=>service?n.targetId===selected.id:resolveLifeTarget(life,n.targetId)?.region===selected.id);
        if(npc)lifePortraitWindow(sheet,npc.id,-w/2+53,37,98,102);
        else v4Icon(sheet,selected.icon,-w/2+53,37,62);
        const titleW=w-214,titleLeft=-w/2+128;
        v4Text(sheet,'DestinationName',selected.label,titleLeft+titleW/2,65,titleW,38,23,INK,true);
        const badge=lifePill(sheet,'DiscoveryBadge',selected.discovered?'已发现':'尚未发现',w/2-45,65,73,25,selected.discovered);badge.children[badge.children.length-1].name='DiscoveryStatus';
        const description=npc?npc.name+'正在这里':LIFE_REGIONS.find(r=>r.id===selected.regionId)?.description||'沿着园区道路，亲自发现新的地标。';
        v4Text(sheet,'DestinationDetail',selected.available?description:selected.reason||description,49,-4,w-127,38,14,MUTED,true);
        const go=v4Button(sheet,'MapFastTravel',selected.available?'一键直达':selected.discovered?'暂不可直达':'先发现这里',-w*.23,-48,w*.49,47,()=>{if(selected.available)invoke('life:travel:'+selected.id);},{enabled:selected.available,size:20});go.node.addComponent(BlockInputEvents);
        const walk=v4Button(sheet,'MapWalk','沿路前往',w*.27,-48,w*.42,47,()=>invoke(selected.walkAction),{surface:'paper',size:18});walk.node.addComponent(BlockInputEvents);
        v4Text(sheet,'TravelRule','仅可直达已发现的地标',0,-81,w-30,23,12,MUTED,true,1);
    }
    function drawServices():void {
        clear(serviceBar);const services=places.filter(p=>p.id.startsWith('life-'));
        services.forEach((p,i)=>{const cell=w/3,button=v4Button(serviceBar,'SelectService-'+p.id,SHORT[p.id]||p.label,-w/2+cell*(i+.5),0,cell-6,36,()=>select(p),{surface:selected.id===p.id?'green':'paper',icon:p.icon,size:12});button.node.addComponent(BlockInputEvents);});
    }
    drawPins();drawDetails();drawServices();
    const point=basePoint(selected),offset=Math.max(0,Math.min(mapH-viewportH,mapH/2-point.y-viewportH/2));
    content.setPosition(0,viewportH/2+offset,0);
}

import { Node } from 'cc';
import type { LifeState } from './LifeCore';
import { getLifeSceneFacts } from './LifeNpcState';
import { WorldV4Geometry } from '../v4/WorldV4Geometry';
import type { WorldV4ModelFactory } from '../v4/WorldV4Models';
import { v4Distance, type V4NavPoint, type WorldV4Navigation } from '../v4/WorldV4Navigation';
import { buildLifeCareBed, buildLifeClinicCanopy, buildLifeMedicalCart } from './LifeCareGeometry';
import { buildLifePlacementOutline, lifeHouseFacing } from './LifeParkGeometry';

const WOOD='#ad8755',CREAM='#eee0bd',LEAF='#81a951';
export type LifeHarvestTargetId='bowl'|'supply'|'seedbed'|'basket';
export const LIFE_FARM_POINTS={plants:[{x:-94,z:-61.8},{x:-92.4,z:-61.8}],basket:{x:-92,z:-59.6},bowl:{x:-94,z:-58},supply:{x:-90,z:-58},seedbed:{x:-88.5,z:-61}};
/** Physical feedback for saved choices; these meshes never own or grant progress. */
export class LifeWorldFeedback {
    private readonly root:Node;private readonly camp:Node;private readonly nursery:Node;private readonly farm:Node;
    private readonly campBed:Node;private readonly nurseryClinic:Node;private readonly timber:Node;private readonly debris:Node[]=[];
    private readonly rooted:Node[]=[];private readonly holes:Node[]=[];private readonly plot:Node;private readonly sticker:Node;private readonly supplyTag:Node;private readonly chart:Node;private readonly bill:Node;private readonly shelf:Node[]=[];
    private life:LifeState|undefined;private farmVisible=false;private feeding=0;private preview:Node|null=null;private previewChoice:'sheltered'|'near-care'|null=null;
    constructor(private readonly f:WorldV4ModelFactory,parent:Node,private readonly navigation:WorldV4Navigation){
        this.root=f.group(parent,'LifeV61_PhysicalFeedback');this.camp=f.group(this.root,'FirstDayFieldCare');this.nursery=f.group(this.root,'NurseryOnSiteServices');this.farm=f.group(this.root,'TwoRootedHarvestPortions');
        this.mesh(this.camp,'ClinicCanopy',buildLifeClinicCanopy(),-27,8.2);
        this.mesh(this.camp,'ClinicCheckTable',buildLifeMedicalCart(),-27,8.2);
        this.mesh(this.camp,'DeliveryCounter',buildLifeMedicalCart(),-24,17);
        this.campBed=this.mesh(this.camp,'TemporaryDryCareBed',buildLifeCareBed(),-31,12.8);
        this.nurseryClinic=f.group(this.nursery,'TravellingDoctorStation');this.mesh(this.nurseryClinic,'NurseryClinicCanopy',buildLifeClinicCanopy(),-79,15.7);
        this.mesh(this.nurseryClinic,'DoctorMobileMedicineCart',buildLifeMedicalCart(),-79,15.7);
        this.timber=this.mesh(this.nursery,'LiangOnSiteMaterialRack',new WorldV4Geometry().box(0,.3,0,2.1,.6,.75,WOOD,0,.05).box(0,.67,0,2.3,.12,.8,'#c5a16c',0,.03),-93,23.6);
        for(const [i,p]of [[-99,29],[-98.5,30]].entries())this.debris.push(this.mesh(this.nursery,`FoundationDebris_${i}`,new WorldV4Geometry().box(0,.16,0,.9,.22,.28,WOOD,.45,.025).sphere(.32,.18,.25,.3,.2,.24,'#a7a994',0,10,7),p[0],p[1]));
        const firstFootprints=new WorldV4Geometry().sphere(-.22,.02,0,.14,.018,.23,'#c9b392',0,10,6).sphere(.22,.02,.4,.14,.018,.23,'#c9b392',0,10,6);
        this.mesh(this.nursery,'MilletHomeFootprints',firstFootprints,-94,41.8);
        this.chart=this.mesh(this.nursery,'CheckedRecoveryPlaque',new WorldV4Geometry().box(0,1.25,0,.75,.72,.07,CREAM,0,.05).pipe({x:-.20,y:1.23,z:.055},{x:-.04,y:1.08,z:.055},.035,'#628e66',7).pipe({x:-.04,y:1.08,z:.055},{x:.25,y:1.43,z:.055},.035,'#628e66',7),-99.8,31);
        for(let i=0;i<2;i++){
            this.holes.push(this.mesh(this.farm,`HarvestHole_${i}`,new WorldV4Geometry().disc(0,.018,0,.29,.31,'#644f34',0,16),LIFE_FARM_POINTS.plants[i].x,LIFE_FARM_POINTS.plants[i].z));
            const geo=new WorldV4Geometry().pipe({x:0,y:.09,z:0},{x:0,y:.45,z:0},.035,'#b2c17b',8);
            for(const side of [-1,1]){geo.sphere(side*.17,.4,.03,.25,.10,.16,LEAF,side*.5,12,8).sphere(side*.10,.59,0,.18,.16,.13,'#98b969',side*.4,12,8);for(let j=0;j<3;j++)geo.pipe({x:0,y:.14,z:0},{x:side*(.08+j*.025),y:.02,z:j*.04-.04},.012,'#d7c696',6);}
            this.rooted.push(this.mesh(this.farm,`WholeRootedHarvest_${i}`,geo));
        }
        this.mesh(this.farm,'ThirdBoltingPlantObservationOnly',new WorldV4Geometry().pipe({x:0,y:0,z:0},{x:0,y:1,z:0},.035,'#9cac65',8).sphere(-.15,.35,0,.23,.09,.14,LEAF,0,10,7).sphere(.1,.58,0,.18,.08,.13,LEAF,0,10,7).sphere(0,1.02,0,.14,.11,.14,'#ddcf81',0,10,7),-90.8,-61.8);
        this.mesh(this.farm,'PhysicalHarvestBasket',new WorldV4Geometry().box(0,.19,0,.90,.36,.68,WOOD,0,.07).box(0,.39,0,.94,.06,.72,'#c4a775',0,.02),LIFE_FARM_POINTS.basket.x,LIFE_FARM_POINTS.basket.z);
        this.mesh(this.farm,'MilletDailyBowl',new WorldV4Geometry().cylinder(0,.13,0,.31,.41,.22,'#d6b77f',16).disc(0,.25,0,.35,.35,'#eaddb7',0,20),LIFE_FARM_POINTS.bowl.x,LIFE_FARM_POINTS.bowl.z);
        this.mesh(this.farm,'SupplyDestinationCrate',new WorldV4Geometry().box(0,.26,0,.85,.5,.68,WOOD,0,.06).box(0,.53,0,.87,.05,.70,'#c6aa76',0,.02),LIFE_FARM_POINTS.supply.x,LIFE_FARM_POINTS.supply.z);
        this.mesh(this.farm,'TransplantDestinationBed',new WorldV4Geometry().box(0,.12,0,1.0,.22,.85,WOOD,0,.035).box(0,.25,0,.86,.06,.71,'#705734'),LIFE_FARM_POINTS.seedbed.x,LIFE_FARM_POINTS.seedbed.z);
        this.plot=this.mesh(this.farm,'PermanentSecondPlot',new WorldV4Geometry().box(0,.06,0,2.6,.12,2.1,'#8c7048',0,.10).sphere(-.6,.33,0,.28,.28,.24,LEAF,0,12,8).sphere(.6,.33,0,.28,.28,.24,LEAF,0,12,8),-86.5,-64);
        this.sticker=this.mesh(this.farm,'EarnedFreshLeafSticker',new WorldV4Geometry().disc(0,.02,0,.55,.53,'#ead7a8',0,20).sphere(0,.045,0,.18,.018,.27,LEAF,0,14,8),-94,-57.4);
        this.supplyTag=this.mesh(this.farm,'FulfilledFirstSupplyTag',new WorldV4Geometry().box(0,.75,0,.5,.35,.05,CREAM,0,.025),-90,-58.25);
        const shop=f.group(this.root,'ShopLedgerFeedback');
        this.bill=this.mesh(shop,'OutstandingPrescriptionDebt',new WorldV4Geometry().box(0,1.15,0,.64,.76,.06,CREAM,0,.04).box(0,1.18,.05,.37,.035,.015,'#b07856'),87.5,27.8);
        for(let i=0;i<3;i++)this.shelf.push(this.mesh(shop,`PurchasedCarePackSlot_${i}`,new WorldV4Geometry().box(0,.18,0,.23,.34,.18,i===0?'#a8bc98':'#dfd3ad',0,.035),86.8+i*.32,28));
        this.apply(undefined);
    }
    private mesh(parent:Node,name:string,g:WorldV4Geometry,x=0,z=0):Node{const n=this.f.mesh(parent,name,g);n.setPosition(x,this.f.groundHeight(x,z),z);return n;}
    previewHouse(choice:'sheltered'|'near-care'|null):void{
        this.previewChoice=choice;
        const building=this.life?.buildings.warmhouse,placement=this.navigation.buildings.find(p=>p.id==='life-warmhouse');
        // A preview is ephemeral and costs/grants nothing. Its legal site comes from the same navigation record as the final house.
        if(!choice||!building||building.stage>0||building.complete||!placement){if(this.preview){this.f.release(this.preview);this.preview=null;}return;}
        if(!this.preview){
            this.preview=this.f.group(this.nursery,'LegalWarmhousePlacementPreview');
            this.preview.setPosition(placement.x,this.f.groundHeight(placement.x,placement.z),placement.z);
            const cottage=this.f.referenceProp(this.preview,'cottage','V42Shared_PlacementCottage');
            const outline=this.f.mesh(this.preview,'ValidPlacementOutlineAndEntrance',buildLifePlacementOutline());
            const size=placement.scale||1;cottage.setScale(size,size,size);outline.setScale(size,size,size);
        }
        // Match the finished model exactly; cancel/confirmation release the complete preview, including its door arrow.
        this.preview.setRotationFromEuler(0,lifeHouseFacing(choice),0);this.preview.active=true;
    }
    apply(life:LifeState|undefined):void{
        const was=this.life?.v61?.firstHarvest.committed.includes('bowl');this.life=life;const facts=getLifeSceneFacts(life),phase=life?.v61?.tutorial.servicePhase;
        this.camp.active=phase==='camp';this.campBed.active=!!life?.buildings.ward.complete;
        this.nurseryClinic.active=phase==='nursery';this.timber.active=phase==='nursery'&&!facts.firstHomeFeed;
        this.debris.forEach((n,i)=>n.active=life?.v61?.tutorial.mode==='new'&&(life?.v61?.tutorial.clearGround||0)<=i);
        this.previewHouse(this.previewChoice);
        this.chart.active=facts.rabbitRecovery==='healthy';this.plot.active=facts.secondPlot;this.sticker.active=life?.flags.includes('homegrown-fed')||false;this.supplyTag.active=facts.firstHarvest.includes('supply');this.bill.active=facts.creditState==='owed';
        this.shelf.forEach((n,i)=>n.active=i>(life?.purchases.medicine||0)-1);
        const h=life?.v61?.firstHarvest,show=!!h&&h.status!=='legacy'&&(life?.crops.status==='ready'||h.status==='picked'||h.status==='confirmed');
        // The second plot is a permanent world change, including saves migrated after their old first harvest.
        this.farmVisible=show||facts.secondPlot||!!life?.flags.includes('homegrown-fed');this.farm.active=this.farmVisible;
        for(let i=0;i<2;i++){
            const picked=(h?.picked||0)>i,destination=h?.status==='confirmed'?h.committed[i]:h?.pending[i];
            const p=picked?destination?LIFE_FARM_POINTS[destination]:{x:LIFE_FARM_POINTS.basket.x+(i-.5)*.32,z:LIFE_FARM_POINTS.basket.z}:LIFE_FARM_POINTS.plants[i];
            this.rooted[i].active=show&&!(h?.status==='confirmed'&&destination==='bowl');this.rooted[i].setPosition(p.x,this.f.groundHeight(p.x,p.z)+(picked?.40:0),p.z);this.holes[i].active=show&&picked;
        }
        if(!was&&h?.committed.includes('bowl'))this.feeding=4.0;
    }
    update(dt:number,center:V4NavPoint):void{this.root.active=!!this.life;this.nursery.active=v4Distance(center,{x:-90,z:25})<95;this.farm.active=this.farmVisible&&v4Distance(center,LIFE_FARM_POINTS.basket)<95;this.feeding=Math.max(0,this.feeding-dt);}
    get harvestTargets():Array<{id:LifeHarvestTargetId;label:string;world:{x:number;y:number;z:number}}>{if(!this.farmVisible)return [];return (['basket','bowl','supply','seedbed'] as LifeHarvestTargetId[]).map(id=>({id,label:{basket:'菜篮',bowl:'米粒的餐碗',supply:'供货筐',seedbed:'二号育苗床'}[id],world:{...LIFE_FARM_POINTS[id],y:this.f.groundHeight(LIFE_FARM_POINTS[id].x,LIFE_FARM_POINTS[id].z)+(id==='basket'?.7:id==='bowl'?.28:.6)}}));}
    get isFeeding():boolean{return this.feeding>0;}
    get placementPreviewPoint():V4NavPoint|null{return this.preview?.active?{x:this.preview.position.x,z:this.preview.position.z}:null;}
    get stats(){return{rootedPlants:this.rooted.filter(n=>n.active).length,harvestHoles:this.holes.filter(n=>n.active).length,secondPlot:this.plot.active,leafSticker:this.sticker.active,temporaryCare:this.camp.active,debris:this.debris.filter(n=>n.active).length,placementPreview:{visible:!!this.preview?.active,choice:this.previewChoice,facing:this.preview?.eulerAngles.y??null,position:this.preview?{x:this.preview.position.x,z:this.preview.position.z}:null}};}
    destroy():void{this.f.release(this.root);}
}

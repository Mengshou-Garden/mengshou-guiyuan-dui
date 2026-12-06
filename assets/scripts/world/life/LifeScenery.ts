import { Node } from 'cc';
import { WorldV4Geometry } from '../v4/WorldV4Geometry';
import { V4_LIFE_CHANNEL, V4_LIFE_BRIDGE, v4Distance, type V4NavPoint, type WorldV4Navigation } from '../v4/WorldV4Navigation';
import type { WorldV4ModelFactory, V4AnimatedModel } from '../v4/WorldV4Models';
import { LIFE_REGIONS, getLifeTarget } from './LifeLocations';
import type { LifeState } from './LifeCore';
import { resolveLifeTarget } from './LifeServicePoints';
import { LifeNpcScenery } from './LifeNpcScenery';
import { LifeWorldFeedback,LIFE_FARM_POINTS } from './LifeWorldFeedback';
import { buildLifeCareBed, buildLifeWardMedicalTrim, buildLifeCourtyardPaving } from './LifeCareGeometry';
import { buildLifeRabbitShelter, buildLifeWelcomeGate, buildLifeFlowerBorder, lifeHouseFacing } from './LifeParkGeometry';

type Species = 'rabbit' | 'monkey' | 'penguin';
/** Structural subset of LifeState: the view cannot mutate the simulation. */
export type LifeSceneryState = LifeState;
interface RegionScene {
    id: string; center: V4NavPoint; node: Node | null;
    apply: Array<() => void>; animate:Array<(time:number)=>void>; actors: Array<{ model: V4AnimatedModel; origin: V4NavPoint; visitor: boolean }>;
}
interface AnimalScene { model: V4AnimatedModel; sick: Node; recovery: Node; healthy: Node }
const COLORS = { timber: '#805b35', wood: '#b98e57', cream: '#f1e0b5', green: '#548368', gold: '#dfb263', water: '#81bcb6', soil: '#92703e' };
const ORIGINS: Record<Species, string> = { rabbit: 'life-rabbit', monkey: 'life-monkey', penguin: 'life-penguin' };
const BUILDING_STORY: Record<string, string> = { 'life-ward': 'ward', 'life-warmhouse': 'warmhouse', 'life-orchard': 'treehouse', 'life-pool': 'pool' };

/** Regional instances of the locked V4.2 mesh kit. Far areas release their mesh
 * references; construction/care/crops are rebuilt from saved state on return. */
export class LifeScenery {
    readonly node: Node;
    private state: LifeSceneryState | undefined;
    private readonly regions: RegionScene[];
    private readonly animals = new Map<Species, AnimalScene>();
    private readonly npcScenery:LifeNpcScenery;
    private readonly feedback:LifeWorldFeedback;
    private lastTime=0;
    private lastCull = -100;
    private disposed = false;
    private photoActorsHidden=false;
    constructor(private readonly factory: WorldV4ModelFactory, parent: Node, private readonly navigation: WorldV4Navigation) {
        this.node = factory.group(parent, 'LifeWorld_ContinuousRegions');
        this.npcScenery = new LifeNpcScenery(factory,this.node,navigation);
        this.feedback = new LifeWorldFeedback(factory,this.node,navigation);
        this.regions = [
            { id: 'camp', center: { x: -10, z: 24 } },
            { id: 'forest', center: { x: -53, z: -31 } },
            ...LIFE_REGIONS,
        ].map(region => ({ id: region.id, center: region.center, node: null, apply: [], animate:[], actors: [] }));
    }
    apply(life: LifeSceneryState | undefined): void {
        this.state = life; this.npcScenery.apply(life);this.feedback.apply(life);
        for (const region of this.regions) for (const update of region.apply) update();
        this.lastCull = -100;
    }
    get stats() {
        const active = (regionId: string, name: string) => this.regions.find(region => region.id === regionId)?.node?.children.find(node => node.name === name)?.active || false;
        const buildingVisuals: Record<string, { completeModel: boolean; constructionStages: number; facing: number }> = {};
        for (const region of this.regions) for (const building of region.node?.children || []) {
            if (!building.name.startsWith('LifeBuilding_')) continue;
            buildingVisuals[building.name.slice('LifeBuilding_'.length)] = { completeModel: building.children.some(node => node.name.startsWith('V42Shared_') && node.active), constructionStages: building.children.filter(node => node.name.startsWith('Construction_') && node.active).length, facing: building.children.find(node => node.name.startsWith('V42Shared_'))?.eulerAngles.y || 0 };
        }
        const animalVisuals: Record<string, { x: number; z: number; size: number; visible: boolean; sick: boolean; recovering: boolean; healthy: boolean }> = {};
        for (const [species, actor] of this.animals) animalVisuals[species] = { x: actor.model.node.position.x, z: actor.model.node.position.z, size: actor.model.node.scale?.x || 1, visible: actor.model.node.active, sick: actor.sick.active, recovering: actor.recovery.active, healthy: actor.healthy.active };
        return {
            loadedRegions: this.regions.filter(region => region.node).map(region => region.id), animalInstances: this.animals.size,
            buildingVisuals, bridgeDecks: [1, 2, 3].map(index => active('wetland', `WetlandBridgeDeck_${index}`)), bridgeHandrails: active('wetland', 'WetlandBridgeFinishedHandrails'), bridgeSupports: active('wetland', 'WetlandBridgeBuiltAbutments'),
            crops: { planted: active('orchard', 'PlantedSeedlings'), ready: active('orchard', 'HarvestableVegetables'), watered: active('orchard', 'WateredSoil') },
            visitors: this.regions.find(region => region.id === 'garden')?.actors.filter(actor => actor.visitor && actor.model.node.active).length || 0,
            memories: { bellPorch: active('orchard', 'EarnedTreehouseBell'), bellCabinet: active('orchard', 'EarnedTreehouseBellCabinet'), schoolRabbit: active('garden', 'SchoolVisitRabbitMarker'), schoolPenguin: active('garden', 'SchoolVisitPenguinMarker') },
            animals: animalVisuals,
            staff: this.npcScenery.staff, npcs: this.npcScenery.stats, physicalFeedback:this.feedback.stats,
        };
    }
    private ground(x: number, z: number): number { return this.factory.groundHeight(x, z); }
    private mesh(parent: Node, name: string, geo: WorldV4Geometry, x = 0, z = 0, water = false): Node {
        const result = this.factory.mesh(parent, name, geo, false, water ? 'water' : 'matte');
        if (x || z) result.setPosition(x, this.ground(x, z), z);
        return result;
    }
    private furniture(parent: Node, id: string, x: number, z: number, yaw = 0): Node {
        const node = this.factory.decoration(parent, id);
        node.setPosition(x, this.ground(x, z), z); node.setRotationFromEuler(0, yaw, 0); return node;
    }
    private npc(region: RegionScene, name: string, x: number, z: number, apron: string, visitor = false): void {
        const model = this.factory.ranger(region.node!); model.node.name = `LifeNPC_${name}`;
        model.node.setPosition(x, this.ground(x, z), z); model.node.setRotationFromEuler(0, visitor ? 180 : -20, 0);
        const size = visitor ? .92 : 1; model.node.setScale(size, size, size);
        this.mesh(model.body, 'RoleApronAndBadge', new WorldV4Geometry().box(0, 1.18, .27, .53, .55, .07, apron, 0, .035).box(.16, 1.36, .32, .12, .13, .025, COLORS.cream, 0, .015));
        region.actors.push({ model, origin: { x, z }, visitor });
        if (visitor) region.apply.push(() => { model.node.active = !!this.state?.business.opened && this.state.day !== undefined && this.state.business.lastOpenDay === this.state.day; });
    }
    private sign(parent: Node, name: string, x: number, z: number, color = COLORS.green, medical = false, yaw = 0): void {
        const g = new WorldV4Geometry().surface(1).box(0, 1.3, 0, .14, 2.6, .14, COLORS.timber).box(0, 2.2, 0, 1.45, .85, .16, COLORS.wood, 0, .055).surface(-1).box(0, 2.2, .1, 1.23, .64, .045, color, 0, .04);
        if (medical) g.box(0, 2.2, .14, .15, .47, .025, COLORS.cream).box(0, 2.2, .15, .46, .15, .025, COLORS.cream);
        else g.sphere(0, 2.2, .15, .16, .23, .035, COLORS.cream, 0, 10, 6);
        const n = this.mesh(parent, name, g, x, z); n.setRotationFromEuler(0, yaw, 0);
    }
    private fence(parent: Node, name: string, points: V4NavPoint[], height = .85): Node {
        const g = new WorldV4Geometry().surface(1);
        for (let i = 1; i < points.length; i++) {
            const a = points[i - 1], b = points[i], steps = Math.max(1, Math.ceil(v4Distance(a, b) / 2));
            for (let j = 0; j <= steps; j++) { const t = j / steps, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t; g.box(x, this.ground(x, z) + height * .5, z, .12, height, .12, COLORS.timber, 0, .025); }
            for (const y of [.38, .75]) g.pipe({ x: a.x, y: this.ground(a.x, a.z) + height * y, z: a.z }, { x: b.x, y: this.ground(b.x, b.z) + height * y, z: b.z }, .045, COLORS.wood, 7);
        }
        return this.mesh(parent, name, g);
    }
    private building(region: RegionScene, id: string): void {
        const placement = this.navigation.buildings.find(building => building.id === id); if (!placement) return;
        const group = this.factory.group(region.node!, `LifeBuilding_${id}`);
        group.setPosition(placement.x, this.ground(placement.x, placement.z), placement.z);
        const prototype = this.factory.referenceProp(group, placement.kind === 'beacon' ? 'cottage' : placement.kind, `V42Shared_${placement.kind}`);
        const scale = placement.scale || 1; prototype.setScale(scale, scale, scale); prototype.setRotationFromEuler(0, placement.yaw || 0, 0);
        if (id === 'life-ward') this.factory.mesh(prototype, 'WardMedicalDoorSignAndAwning', buildLifeWardMedicalTrim());
        this.factory.mesh(group, 'BuildingSoftContact', new WorldV4Geometry().shadow(.15, .045, .12, placement.width * .68, placement.depth * .66, .32), true);
        const story = BUILDING_STORY[id]; if (!story) return;
        const w = placement.width, d = placement.depth, foundation = new WorldV4Geometry().surface(5).box(0, .07, 0, w + .2, .14, d + .2, '#babba1', 0, .08);
        for (const x of [-w * .5, w * .5]) for (const z of [-d * .5, d * .5]) foundation.surface(1).box(x, .35, z, .12, .7, .12, COLORS.wood);
        const base = this.mesh(group, 'MarkedFoundation', foundation), stages: Node[] = [];
        const frame = new WorldV4Geometry().surface(1);
        if (placement.kind === 'pool') {
            frame.surface(5); for (const z of [-d * .43, d * .43]) frame.box(0, .25, z, w * .9, .42, .45, '#b5bba5', 0, .12);
            for (const x of [-w * .43, w * .43]) frame.box(x, .25, 0, .45, .42, d * .8, '#b5bba5', 0, .12);
            frame.box(w * .27, .6, -d * .3, .85, .65, .8, '#c5c9b0', 0, .1);
        } else if (placement.kind === 'treehouse') {
            for (const x of [-w * .36, w * .36]) for (const z of [-d * .36, d * .36]) frame.box(x, .65, z, .22, 1.3, .22, COLORS.timber, 0, .02);
            frame.box(0, 1.3, 0, w * .86, .18, d * .86, COLORS.wood, 0, .04);
        } else {
            frame.box(0, .23, 0, w * .92, .19, d * .92, COLORS.wood, 0, .04);
            for (const x of [-w * .47, w * .47]) for (const z of [-d * .47, d * .47]) frame.box(x, .6, z, .17, 1.2, .17, COLORS.timber, 0, .02);
        }
        stages.push(this.mesh(group, 'Construction_1_TimberFrame', frame));
        stages.push(this.mesh(group, 'Construction_2_WallPanels', new WorldV4Geometry().surface(2).box(0, .8, -d * .45, w * .94, 1.45, .16, COLORS.cream).box(-w * .45, .8, 0, .16, 1.45, d * .85, COLORS.cream)));
        stages.push(this.mesh(group, 'Construction_3_CareEquipment', new WorldV4Geometry().box(.7, .55, .4, 1.8, .2, 1.2, COLORS.cream, 0, .1).box(-.8, .3, 1.4, .8, .6, .8, COLORS.wood, 0, .04)));
        const work = new WorldV4Geometry().surface(1);
        for (const x of [-w * .5 - .3, w * .5 + .3]) { work.box(x, 1.25, 0, .13, 2.5, .13, COLORS.wood); work.box(x, 1.3, 0, .65, .13, d + .7, COLORS.wood); }
        const scaffold = this.mesh(group, 'ConstructionScaffold', work);
        region.apply.push(() => { const progress = this.state?.buildings[story]; const complete = !!progress?.complete, stage = progress?.stage || 0; prototype.active = complete; if (story === 'warmhouse') prototype.setRotationFromEuler(0, lifeHouseFacing(progress?.placement), 0); base.active = !complete; scaffold.active = stage > 0 && !complete; stages.forEach((node, index) => { node.active = !complete && stage > index; }); });
    }
    private shelter(parent: Node, name: string, x: number, z: number, color: string): void {
        const g = new WorldV4Geometry().surface(1);
        for (const xx of [-1.8, 1.8]) for (const zz of [-1.2, 1.2]) g.box(xx, 1.4, zz, .12, 2.8, .12, COLORS.timber);
        g.surface(-1).box(0, 2.8, 0, 4.1, .18, 2.9, color, 0, .1).box(0, .18, -.3, 2.5, .15, 1.65, COLORS.cream, 0, .14);
        this.mesh(parent, name, g, x, z);
    }
    private camp(region: RegionScene): void {
        this.mesh(region.node!, 'RainShelterForMillet', buildLifeRabbitShelter(), -21, 3.6);
        this.mesh(region.node!, 'CampCareCourtyardStonePath', buildLifeCourtyardPaving([
            { x: -21, z: 6.2 }, { x: -21, z: 12.2 }, { x: -27, z: 12.2 }, { x: -27, z: 9.1 },
            { x: -27, z: 12.2 }, { x: -31, z: 14 }, { x: -27, z: 12.2 }, { x: -24, z: 18 },
        ], (x, z) => this.ground(x, z)));
        this.mesh(region.node!, 'CampCarePathFlowerBorders', buildLifeFlowerBorder([
            { x: -23.1, z: 6.1 }, { x: -18.9, z: 7.7 }, { x: -18.9, z: 10.1 },
            { x: -23.2, z: 14.1 }, { x: -25.6, z: 14.1 }, { x: -29.4, z: 10.5 },
            { x: -32.6, z: 12.5 }, { x: -32.4, z: 15.0 }, { x: -26.4, z: 17.7 },
        ], (x, z) => this.ground(x, z)));
        this.mesh(region.node!, 'DirectorHandbookTable', new WorldV4Geometry().surface(1).box(0, .8, 0, 1.35, .13, .9, COLORS.wood).box(-.48, .4, 0, .12, .8, .6, COLORS.timber).box(.48, .4, 0, .12, .8, .6, COLORS.timber).surface(-1).box(0, .91, .03, .65, .12, .47, COLORS.cream, .16, .025), -8.8, 42);

    }
    private town(region: RegionScene): void {
        for (const id of ['life-clinic', 'life-pharmacy', 'life-builder', 'life-market']) this.building(region, id);
        this.sign(region.node!, 'ClinicCross', 76.8, 11.1, '#6f9a88', true);
        this.sign(region.node!, 'PharmacyCross', 85.1, 31.8, '#a87578', true, 90);
        this.sign(region.node!, 'BuildingSuppliesSign', 111.3, 9.5);
        this.sign(region.node!, 'SeedStoreSign', 96.1, 48.1, '#b5a35e', false, -90);


        const medicines = new WorldV4Geometry().surface(1).box(0, .9, 0, 1.65, .12, .65, COLORS.wood).surface(-1);
        for (let i = 0; i < 5; i++) medicines.cylinder(-.6 + i * .3, 1.13, 0, .095, .095, .32, i % 2 ? '#bfd4bc' : '#e4dcc4', 9).cylinder(-.6 + i * .3, 1.31, 0, .1, .1, .07, COLORS.gold, 9);
        this.mesh(region.node!, 'PharmacyMedicineBottles', medicines, 86.8, 28);
        const timber = new WorldV4Geometry().surface(1); for (let i = 0; i < 6; i++) timber.box(0, .2 + Math.floor(i / 3) * .21, (i % 3) * .24, 2.6, .18, .19, COLORS.wood, 0, .025);
        this.mesh(region.node!, 'BuildersTimberStock', timber, 113.8, 11.1);
        for (let i = 0; i < 3; i++) this.mesh(region.node!, `SeedAndFeedSack_${i}`, new WorldV4Geometry().sphere(0, .45, 0, .38, .45, .34, i % 2 ? '#c3ba90' : '#b4a378', 0, 11, 7), 96.5 + i * .9, 48.4);
        this.furniture(region.node!, 'town-bench', 102, 30, 90); this.furniture(region.node!, 'town-lamp', 79, 39);
    }
    private nursery(region: RegionScene): void {
        this.building(region, 'life-ward'); this.building(region, 'life-warmhouse');
        const bed = this.mesh(region.node!, 'QuietIsolationBed', buildLifeCareBed(), -82, 12.8);
        region.apply.push(() => { bed.active = !!this.state?.buildings.ward?.complete && this.state?.v61?.tutorial.servicePhase !== 'camp'; });
        // Follow the already traversable nursery road. Flush paving never changes navigation or foot height.
        this.mesh(region.node!, 'NurseryCareCourtyardStonePath', buildLifeCourtyardPaving([{ x: -82, z: 14.2 }, { x: -82, z: 24 }, { x: -94, z: 24 }, { x: -94, z: 42.2 }], (x, z) => this.ground(x, z)));
        this.mesh(region.node!, 'NurseryCarePathFlowerBorders', buildLifeFlowerBorder([
            { x: -84, z: 15.2 }, { x: -84.1, z: 18.7 }, { x: -80, z: 20.7 },
            { x: -85.8, z: 26 }, { x: -89.3, z: 22 }, { x: -96, z: 26.2 },
            { x: -92, z: 35.7 }, { x: -96, z: 39.2 }, { x: -91.9, z: 41.2 },
        ], (x, z) => this.ground(x, z)));
        this.sign(region.node!, 'NurseryQuietCareSign', -78.8, 10.8, '#779c91', true);
        this.shelter(region.node!, 'CoveredFeedAndFreshWater', -110.3, 16, '#c6a36d');
        const feed = new WorldV4Geometry().surface(1).box(0, .75, 0, 2.9, .15, .85, COLORS.wood).surface(-1);
        for (const x of [-.8, .7]) feed.cylinder(x, .9, 0, .32, .42, .19, '#b4bbaa', 16).disc(x, 1.01, 0, .34, .34, x < 0 ? '#dfbd78' : COLORS.water, 0, 16);
        this.mesh(region.node!, 'FeedBowlsAndCleanWater', feed, -110.3, 16);
        this.fence(region.node!, 'NurseryOpenLawnFence', [{ x: -104, z: 39 }, { x: -104, z: 49 }, { x: -85, z: 49 }, { x: -85, z: 44 }]);
        this.furniture(region.node!, 'nursery-bench', -100, 44, -90); this.furniture(region.node!, 'nursery-lamp', -88, 30);
        const path = this.fence(region.node!, 'CompletedQuietPathRope', [{ x: -80, z: 44 }, { x: -75, z: 46 }, { x: -69, z: 44 }, { x: -67, z: 37 }], .55);
        const quietSign = this.furniture(region.node!, 'quiet-path-sign', -74, 42);
        region.apply.push(() => { path.active = !!this.state?.buildings['quiet-path']?.complete; quietSign.active = (this.state?.buildings['quiet-path']?.stage || 0) > 0; });
        const cabinet = this.mesh(region.node!, 'EarnedMedicineCabinet', new WorldV4Geometry().surface(1).box(0, 1.05, 0, 1.4, 2.1, .7, COLORS.wood, 0, .08).surface(-1).box(0, 1.4, .37, 1.2, .85, .06, COLORS.cream).box(0, 1.4, .41, .12, .45, .025, '#92ad98').box(0, 1.4, .42, .45, .12, .025, '#92ad98'), -85.7, 9.5);
        region.apply.push(() => { cabinet.active = !!this.state?.flags?.includes('cabinet-installed'); });
        this.npc(region, '照护员小葵', -106, 21, '#c0b995');
    }
    private orchard(region: RegionScene): void {
        this.building(region, 'life-orchard');
        const plots = new WorldV4Geometry().surface(0), seedlings = new WorldV4Geometry(), grown = new WorldV4Geometry(), watered = new WorldV4Geometry();
        for (let row = 0; row < 3; row++) for (let col = 0; col < 5; col++) {
            const x = -98 + col * 1.5, z = -65 - row * 2, y = this.ground(x, z);
            plots.box(x, y + .07, z, 1.25, .13, 1.4, COLORS.soil, 0, .1);
            seedlings.pipe({ x, y: y + .1, z }, { x, y: y + .42, z }, .035, '#6d9a58', 6).sphere(x - .13, y + .3, z, .2, .08, .12, '#87b565', -.3, 8, 5).sphere(x + .13, y + .37, z, .2, .08, .12, '#78a55e', .4, 8, 5);
            grown.sphere(x, y + .36, z, .32, .35, .3, '#8eae68', 0, 10, 6).sphere(x + .1, y + .25, z + .18, .2, .28, .2, '#d9a155', 0, 10, 6).sphere(x - .2, y + .5, z, .27, .13, .22, '#6d9b57', .3, 9, 6);
            watered.disc(x, y + .142, z, .55, .64, '#796648', 0, 12);
        }
        this.mesh(region.node!, 'FifteenWorkingVegetableBeds', plots); const sprouts = this.mesh(region.node!, 'PlantedSeedlings', seedlings), crop = this.mesh(region.node!, 'HarvestableVegetables', grown), wet = this.mesh(region.node!, 'WateredSoil', watered);
        region.apply.push(() => { const status = this.state?.crops.status || 'empty'; sprouts.active = status === 'planted' || status === 'watered'; crop.active = status === 'ready' && (!this.state?.v61 || ['legacy','confirmed'].includes(this.state.v61.firstHarvest.status)); wet.active = status === 'watered'; });
        const barrel = new WorldV4Geometry().surface(1).cylinder(0, .75, 0, .7, .75, 1.5, COLORS.wood, 16).surface(-1).ring(0, .23, 0, .7, .045, '#687c70', 20).ring(0, 1.2, 0, .74, .045, '#687c70', 20).disc(0, 1.51, 0, .65, .65, COLORS.water, 0, 20);
        this.mesh(region.node!, 'FarmRainwaterBarrel', barrel, -109, -67.4); this.furniture(region.node!, 'orchard-bench', -104.4, -78.2);
        this.fence(region.node!, 'FarmLowBoundary', [{ x: -102, z: -62 }, { x: -102, z: -72 }, { x: -86, z: -72 }], .65);
        for (const [x, z] of [[-106, -88], [-90, -90], [-105, -75]]) {
            // Trunks/canopies belong to the streamed navigation tree layer.
            const fruit = new WorldV4Geometry(); for (let i = 0; i < 6; i++) fruit.sphere(Math.sin(i * 2.4) * 1.3, 3.4 + (i % 2) * .45, Math.cos(i * 2.4), .13, .16, .13, '#d9b761', 0, 9, 6);
            const fruitNode = this.mesh(region.node!, 'OrchardFruit', fruit, x, z); fruitNode.setScale(.73, .73, .73);
        }
        const bell=this.factory.group(region.node!,'EarnedTreehouseBell');bell.setPosition(-96.1,this.ground(-96.1,-85.1),-85.1);
        this.mesh(bell,'BellPost',new WorldV4Geometry().surface(1).pipe({x:0,y:0,z:0},{x:0,y:2.7,z:0},.065,COLORS.timber,8).pipe({x:0,y:2.7,z:0},{x:.6,y:2.7,z:0},.055,COLORS.timber,8));
        const pendulum=this.factory.group(bell,'TouchableBellPendulum');pendulum.setPosition(.6,2.6,0);
        this.mesh(pendulum,'BellCup',new WorldV4Geometry().cylinder(0,-.25,0,.25,.1,.4,COLORS.gold,14).sphere(0,-.5,0,.07,.07,.07,'#8e734f',0,9,6));
        region.animate.push(time=>{const zhou=this.npcScenery.stats.find(a=>a.id==='zhou');pendulum.setRotationFromEuler(0,0,zhou?.activity==='bell-touch'&&v4Distance(zhou,{x:-95.5,z:-84.5})<2?Math.sin(time*4.4)*10:0);});
        const bellCabinet = this.mesh(region.node!, 'EarnedTreehouseBellCabinet', new WorldV4Geometry().surface(1).box(0, .7, -.2, 1.2, 1.4, .16, COLORS.timber, 0, .04).box(-.52, .7, 0, .16, 1.4, .6, COLORS.wood, 0, .04).box(.52, .7, 0, .16, 1.4, .6, COLORS.wood, 0, .04).box(0, .1, 0, 1.2, .2, .6, COLORS.wood, 0, .04).box(0, 1.35, 0, 1.3, .17, .65, COLORS.wood, 0, .04).surface(-1).cylinder(0, .72, .14, .24, .1, .4, COLORS.gold, 14).sphere(0, .48, .14, .065, .065, .065, '#8e734f', 0, 9, 6).box(0, 1.16, .32, .7, .14, .03, COLORS.cream), -96.1, -82.4);
        region.apply.push(() => { const earned = !!this.state?.flags?.includes('bell-placed'), cabinet = this.state?.choices?.['side-bell-3'] === 'cabinet'; bell.active = earned && !cabinet; bellCabinet.active = earned && cabinet; });

    }
    private wetland(region: RegionScene): void {
        this.building(region, 'life-pool');
        const channel = V4_LIFE_CHANNEL, bridge = V4_LIFE_BRIDGE;
        const water = new WorldV4Geometry().worldSurface(6).box(channel.x, -.12, channel.z, channel.halfX * 2, .1, channel.halfZ * 2, COLORS.water);
        this.mesh(region.node!, 'WetlandLivingWaterChannel', water, 0, 0, true);
        const banks = new WorldV4Geometry();
        for (let i = 0; i < 28; i++) { const x = channel.x - 8 + (i % 14) * 1.2, z = channel.z + (i < 14 ? -1 : 1) * 1.7; if (Math.abs(x - bridge.x) < 2.7) continue; const y = this.ground(x, z); banks.surface(5).sphere(x, y + .08, z, .5, .18, .38, '#a8b69a', 0, 9, 6).surface(-1).pipe({ x, y, z }, { x: x + .07, y: y + 1.3, z }, .025, '#8c9f62', 6).sphere(x + .07, y + 1.27, z, .07, .22, .07, '#a89161', 0, 7, 5); }
        this.mesh(region.node!, 'ReedBedsAndChannelBanks', banks);
        const abutments = new WorldV4Geometry().surface(1), decks: Node[] = [];
        for (const x of [bridge.x - 2.3, bridge.x + 2.3]) for (const z of [bridge.z - 4, bridge.z + 4]) abutments.box(x, .65, z, .24, 1.3, .24, COLORS.timber, 0, .025);
        const builtSupports = this.mesh(region.node!, 'WetlandBridgeBuiltAbutments', abutments);
        const survey = new WorldV4Geometry().surface(1); for (const x of [bridge.x - 2.5, bridge.x + 2.5]) for (const z of [bridge.z - 4.2, bridge.z + 4.2]) survey.box(x, this.ground(x, z) + .28, z, .07, .56, .07, COLORS.gold);
        this.mesh(region.node!, 'WetlandBridgeSurveyPosts', survey);
        for (let part = 0; part < 3; part++) { const g = new WorldV4Geometry().surface(1); for (let i = 0; i < 5; i++) g.box(bridge.x, .16, bridge.z + 3.7 - (part * 5 + i) * .52, bridge.width, .18, .48, COLORS.wood, 0, .03); decks.push(this.mesh(region.node!, `WetlandBridgeDeck_${part + 1}`, g)); }
        const rail = new WorldV4Geometry().surface(1); for (const x of [bridge.x - 2.05, bridge.x + 2.05]) rail.pipe({ x, y: 1.05, z: bridge.z - 3.9 }, { x, y: 1.05, z: bridge.z + 3.9 }, .065, COLORS.timber, 8);
        const rails = this.mesh(region.node!, 'WetlandBridgeFinishedHandrails', rail);
        const rampGeo=new WorldV4Geometry().surface(1);for(const side of [-1,1])for(let i=0;i<5;i++)rampGeo.box(bridge.x,.06+i*.025,bridge.z+side*(5.7-i*.34),bridge.width,.09,.36,COLORS.wood,0,.025);
        const accessRamps=this.mesh(region.node!,'ChosenBridgeGentleAccessRamps',rampGeo);region.apply.push(()=>{accessRamps.active=!!this.state?.buildings.bridge.complete&&this.state?.v61?.bridgeType==='ramp';});
        region.apply.push(() => { const progress = this.state?.buildings.bridge; builtSupports.active = (progress?.stage || 0) > 0; decks.forEach(node => { node.active = !!progress?.complete; }); rails.active = !!progress?.complete; });
        this.sign(region.node!, 'OpenEastBankWalkingDetour', 70.9, -77.3, '#719675');
        const gate = new WorldV4Geometry().surface(1).box(-.8, 1, 0, .19, 2, .19, COLORS.wood).box(.8, 1, 0, .19, 2, .19, COLORS.wood).box(0, 1.93, 0, 1.9, .18, .2, COLORS.wood).surface(-1).box(0, .8, 0, 1.4, 1.45, .16, '#729b91').ring(0, 2.15, .2, .36, .055, COLORS.gold, 20);
        this.mesh(region.node!, 'SluiceWheelAndWoodenGate', gate, 79.9, -69.2);
        this.fence(region.node!, 'WildlifeRecoveryQuietFence', [{ x: 99, z: -107 }, { x: 99, z: -113 }, { x: 116, z: -113 }, { x: 116, z: -99 }], .65);
        const platform = new WorldV4Geometry().surface(1); for (let i = 0; i < 10; i++) platform.box(114.5, this.ground(114.5, -82.7) + .08, -84 + i * .36, 3.5, .14, .32, COLORS.wood, 0, .025);
        this.mesh(region.node!, 'WetlandObservationPlatform', platform); this.furniture(region.node!, 'observation-bench', 116, -82.5, 90);
        this.npc(region, '湿地巡护员', 93, -85.8, '#79a7a0');
    }
    private garden(region: RegionScene): void {
        this.building(region, 'life-staff'); this.building(region, 'life-ledger');
        this.fence(region.node!, 'VisitorEntrySideFence', [{ x: -11, z: 79 }, { x: -4.2, z: 79 }]);
        this.fence(region.node!, 'VisitorEntryOtherSide', [{ x: 4.2, z: 79 }, { x: 16, z: 79 }]);
        const gate = this.mesh(region.node!, 'CompletedVisitorWelcomeGate', buildLifeWelcomeGate((x, z) => this.ground(x, z)));
        const supplies = this.mesh(region.node!, 'VisitorGateBuildingSupplies', new WorldV4Geometry().surface(1).box(0, .4, 0, 2.6, .7, 1.3, COLORS.wood, 0, .05), 5.5, 76);
        region.apply.push(() => { gate.active = !!this.state?.buildings['visitor-gate']?.complete; supplies.active = !gate.active; });
        this.sign(region.node!, 'QuietVisitWelcomeSign', 8.2, 83.3); this.furniture(region.node!, 'visitor-bench', 14.5, 86.7, -90); this.furniture(region.node!, 'visitor-lamp', -5, 87);
        for (let i = 0; i < 3; i++) this.npc(region, `首批游客_${i + 1}`, 9.5 + i * 2.1, 85 + (i % 2) * 1.4, ['#bd9467', '#a28ca8', '#83aaa2'][i], true);
        const ledger = new WorldV4Geometry().surface(1).box(0, .9, 0, 1.7, .13, .9, COLORS.wood).surface(-1).box(0, 1.01, 0, .9, .1, .62, COLORS.cream, -.15, .03);
        this.mesh(region.node!, 'DirectorsVisibleAccountBook', ledger, -14.4, 88);
        const schoolMap = this.mesh(region.node!, 'EarnedSchoolVisitMap', new WorldV4Geometry().surface(1).box(0, 1.7, 0, 2, 1.6, .16, COLORS.wood, 0, .06).box(-.7, .75, 0, .13, 1.5, .13, COLORS.timber).box(.7, .75, 0, .13, 1.5, .13, COLORS.timber).surface(-1).box(0, 1.7, .1, 1.8, 1.4, .04, COLORS.cream).box(0, 1.65, .14, 1.35, .1, .03, '#7fa391', .25).sphere(-.5, 1.9, .16, .14, .14, .025, COLORS.gold, 0, 8, 6).sphere(.5, 1.45, .16, .14, .14, .025, COLORS.green, 0, 8, 6), -5.5, 86.2);
        // Two small three-dimensional map badges record the child's first
        // animal choice without adding another animal species or mesh prototype.
        const rabbitMarker = this.mesh(region.node!, 'SchoolVisitRabbitMarker', new WorldV4Geometry().box(.38, 1.99, .16, .7, .7, .04, '#91b27a', 0, .05).sphere(.38, 1.96, .21, .19, .16, .045, COLORS.cream, 0, 12, 8).sphere(.28, 2.17, .21, .055, .17, .035, COLORS.cream, -.16, 10, 6).sphere(.48, 2.17, .21, .055, .17, .035, COLORS.cream, .16, 10, 6).sphere(.31, 1.98, .255, .025, .025, .014, '#40574c', 0, 8, 5).sphere(.45, 1.98, .255, .025, .025, .014, '#40574c', 0, 8, 5), -5.5, 86.2);
        const penguinMarker = this.mesh(region.node!, 'SchoolVisitPenguinMarker', new WorldV4Geometry().box(.38, 1.99, .16, .7, .7, .04, '#86b4b7', 0, .05).sphere(.38, 1.99, .21, .2, .27, .045, '#496568', 0, 12, 8).sphere(.38, 1.94, .26, .14, .18, .025, COLORS.cream, 0, 12, 8).sphere(.31, 2.13, .26, .025, .025, .014, COLORS.cream, 0, 8, 5).sphere(.45, 2.13, .26, .025, .025, .014, COLORS.cream, 0, 8, 5).box(.38, 2.06, .29, .1, .055, .035, COLORS.gold, 0, .02), -5.5, 86.2);
        region.apply.push(() => { schoolMap.active = !!this.state?.flags?.includes('school-map'); const penguin = this.state?.choices?.['side-school-1'] === 'penguin'; rabbitMarker.active = schoolMap.active && !penguin; penguinMarker.active = schoolMap.active && penguin; });
    }
    private load(region: RegionScene): void {
        if (region.node) return;
        region.node = this.factory.group(this.node, `LifeRegion_${region.id}`);
        if (region.id === 'camp') this.camp(region);
        else if (region.id === 'forest') { this.shelter(region.node, 'OldRangerRestShelter', -56, -32.5, '#a58f68'); this.furniture(region.node, 'ranger-station-bench', -58, -32.5); }
        else if (region.id === 'town') this.town(region);
        else if (region.id === 'nursery') this.nursery(region);
        else if (region.id === 'orchard') this.orchard(region);
        else if (region.id === 'wetland') this.wetland(region);
        else if (region.id === 'garden') this.garden(region);
        for (const update of region.apply) update();
    }
    private unload(region: RegionScene): void { if (region.node) this.factory.release(region.node); region.node = null; region.actors = []; region.apply = []; region.animate=[]; }
    private createAnimal(species: Species): AnimalScene {
        const model = this.factory.animal(this.node, species, `LifeAnimal_${species}`);
        const sick = this.mesh(model.node, 'NeedsTreatment', new WorldV4Geometry().box(0, 2.4, 0, .12, .45, .06, '#c48f78', 0, .03).box(0, 2.4, 0, .45, .12, .07, '#c48f78', 0, .03));
        const recovery = this.mesh(model.node, 'QuietRecovery', new WorldV4Geometry().sphere(0, 2.4, 0, .13, .2, .12, '#91bca3', 0, 10, 7));
        const healthy = this.mesh(model.node, 'BondAndGrowth', new WorldV4Geometry().sphere(-.09, 2.4, 0, .13, .13, .09, '#dcb57a', 0, 9, 6).sphere(.09, 2.4, 0, .13, .13, .09, '#dcb57a', 0, 9, 6).sphere(0, 2.31, 0, .15, .13, .09, '#dcb57a', 0, 9, 6));
        return { model, sick, recovery, healthy };
    }
    get harvestTargets(){return this.feedback.harvestTargets;}
    get placementPreviewPoint(){return this.feedback.placementPreviewPoint;}
    get npcTargets(){return this.npcScenery.visibleTargets;}
    previewHouse(choice:'sheltered'|'near-care'|null):void{this.feedback.previewHouse(choice);}
    /** Hide live identities while their temporary commemorative pose is shown. */
    setPhotoActorsHidden(hidden:boolean):void{
        this.photoActorsHidden=hidden;this.npcScenery.setPresentationHidden(hidden);
        if(hidden)for(const actor of this.animals.values())actor.model.node.active=false;
        for(const region of this.regions)for(const actor of region.actors)actor.model.node.active=!hidden&&(!actor.visitor||!!this.state?.business.opened&&this.state.business.lastOpenDay===this.state.day);
    }
    update(time: number, center: V4NavPoint): void {
        if (this.disposed) return;
        this.npcScenery.update(time, center);this.feedback.update(Math.max(0,Math.min(.1,time-this.lastTime)),center);this.lastTime=time;
        if (time - this.lastCull > .35) {
            this.lastCull = time;
            for (const region of this.regions) { const distance = v4Distance(center, region.center); if (distance < 66) this.load(region); else if (distance > 98) this.unload(region); if (region.node) region.node.active = distance < 85; }
        }
        for(const region of this.regions)if(region.node?.active)for(const animate of region.animate)animate(time);
        for (const region of this.regions) if (region.node?.active) for (let i = 0; i < region.actors.length; i++) {
            const actor = region.actors[i];if(this.photoActorsHidden)actor.model.node.active=false;if (!actor.model.node.active) continue;
            if (actor.visitor) { const phase = time * .2 + i * 2, x = actor.origin.x + Math.sin(phase) * .85, z = actor.origin.z + Math.cos(phase) * 1.1; actor.model.node.setPosition(x, this.ground(x, z), z); actor.model.node.setRotationFromEuler(0, Math.atan2(Math.cos(phase) * .85, -Math.sin(phase) * 1.1) * 180 / Math.PI, 0); }
            actor.model.animate(time + i * .71, actor.visitor);
        }
        for (const species of ['rabbit', 'monkey', 'penguin'] as Species[]) {
            const state = this.state?.animals[species], target = resolveLifeTarget(this.state,state?.locationId || ORIGINS[species]); if (!target) continue;
            const distance = v4Distance(center, target.position); let actor = this.animals.get(species);
            if (distance < 64 && !actor) { actor = this.createAnimal(species); this.animals.set(species, actor); }
            if (!actor) continue;
            if (distance > 96) { this.factory.release(actor.model.node); this.animals.delete(species); continue; }
            actor.model.node.active = distance < 78&&!this.photoActorsHidden; if (!actor.model.node.active) continue;
            const sick = state?.health === 'sick', recovery = state?.health === 'recovering', adult = state?.stage === 'grown', growing = state?.stage === 'growing';
            const size = adult ? 1.16 : growing ? .98 : .78;
            const ward = state?.locationId === 'life-ward', wandering = !sick && !recovery && !ward && !!state?.rescued;
            const offset = wandering ? Math.sin(time * .23 + (species === 'monkey' ? 2 : 0)) * .55 : 0;
            let x = target.position.x + offset, z = target.position.z - (ward ? 1.2 : .65), y = this.ground(x, z) + (ward && this.state?.buildings.ward?.complete ? .58 : 0), elevated = ward;
            // These are the same reachable resident surfaces used by V4.2's
            // approved treehouse/pool, transformed by the shared placement.
            if ((species === 'monkey' && state?.locationId === 'life-orchard' && this.state?.buildings.treehouse?.complete) || (species === 'penguin' && state?.locationId === 'life-pool' && this.state?.buildings.pool?.complete)) {
                const building = this.navigation.buildings.find(item => item.id === (species === 'monkey' ? 'life-orchard' : 'life-pool'));
                if (building) {
                    const scale = building.scale || 1, yaw = (building.yaw || 0) * Math.PI / 180, localX = species === 'monkey' ? 2.1 + offset * .15 : -2.425 + offset * .1, localZ = species === 'monkey' ? 2.55 : 1.945;
                    x = building.x + (Math.cos(yaw) * localX + Math.sin(yaw) * localZ) * scale;
                    z = building.z + (-Math.sin(yaw) * localX + Math.cos(yaw) * localZ) * scale;
                    y = this.ground(building.x, building.z) + (species === 'monkey' ? 1.61 : .66) * scale + (species === 'penguin' ? Math.sin(time * 2) * .018 : 0); elevated = true;
                }
            }
            const firstMeal=species==='rabbit'&&state?.locationId==='life-garden'&&this.state?.v61?.firstHarvest.committed.includes('bowl');
            if(firstMeal){x=LIFE_FARM_POINTS.bowl.x;z=LIFE_FARM_POINTS.bowl.z-.65;y=this.ground(x,z);}
            actor.model.node.setPosition(x, y, z);
            actor.model.node.setScale(size, size * (sick ? .9 : 1), size); actor.model.node.setRotationFromEuler(sick ? -8 : 0, 20 + Math.sin(time * .26) * 15, 0);
            actor.model.animate(time, wandering&&!firstMeal, false);if(firstMeal&&this.feedback.isFeeding)actor.model.body.setRotationFromEuler(14+Math.sin(time*9)*2,0,0); actor.sick.active = sick; actor.recovery.active = recovery; actor.healthy.active = state?.health === 'healthy';
            if (actor.model.groundContact) actor.model.groundContact.node.active = !elevated;
        }
    }
    destroy(): void {
        if (this.disposed) return; this.disposed = true;
        for (const region of this.regions) this.unload(region);
        for (const actor of this.animals.values()) this.factory.release(actor.model.node);
        this.animals.clear(); this.npcScenery.destroy();this.feedback.destroy(); this.factory.release(this.node);
    }
}

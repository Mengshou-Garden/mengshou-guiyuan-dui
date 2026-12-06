import assert from 'node:assert/strict';
import test from 'node:test';
import { registerHooks } from 'node:module';
const scripts = new URL('../../assets/scripts/', import.meta.url).href;
const hook = registerHooks({ resolve(specifier, context, next) { return next(context.parentURL?.startsWith(scripts) && specifier.startsWith('.') && !/\.[a-z]+$/.test(specifier) ? specifier + '.ts' : specifier, context); } });
const { LIFE_REGIONS, LIFE_TARGETS } = await import('../../assets/scripts/world/life/LifeLocations.ts');
const { WORLD_V4_TARGETS, WORLD_V4_REGIONS } = await import('../../assets/scripts/world/v4/WorldV4Content.ts');
const {createLifeState}=await import('../../assets/scripts/world/life/LifeCore.ts');
const {resolveLifeTarget}=await import('../../assets/scripts/world/life/LifeServicePoints.ts');
const { WorldV4Navigation, V4_WORLD_BOUNDS, V4_LIFE_BRIDGE, V4_LIFE_CHANNEL, V4_STREAM_CROSSINGS, v4Distance, v4RiverX, v4Water, v4RegionAt } = await import('../../assets/scripts/world/v4/WorldV4Navigation.ts');
hook.deregister();
const navigation = new WorldV4Navigation(WORLD_V4_TARGETS);
const camp = { x: 0, z: 37 };
function traverse(start, end, state, label) {
    assert.ok(navigation.walkable(start, state), `${label}: invalid start`);
    assert.ok(navigation.walkable(end, state), `${label}: invalid end`);
    const path = navigation.path(start, end, state); assert.ok(path, `${label}: no continuous route`);
    let from = start, samples = 0, length = 0;
    for (const to of path) {
        assert.ok(navigation.clearSegment(from, to, state), `${label}: segment cuts an obstacle`);
        const distance = v4Distance(from, to), count = Math.max(1, Math.ceil(distance / .25));
        for (let i = 1; i <= count; i++) {
            const point = { x: from.x + (to.x - from.x) * i / count, z: from.z + (to.z - from.z) * i / count };
            assert.ok(navigation.walkable(point, state), `${label}: collision at ${JSON.stringify(point)}`); samples++;
        }
        length += distance; from = to;
    }
    assert.ok(v4Distance(from, end) < 1e-6, `${label}: did not arrive`);
    return { samples, length, path };
}

test('V6 temporary care and onsite construction points are reachable without moving permanent buildings',()=>{
    const life=createLifeState(),permanent=navigation.buildings.find(b=>b.id==='life-clinic');assert.ok(permanent.x>60);
    let from=LIFE_TARGETS.find(t=>t.id==='life-rabbit').position;
    for(const id of ['life-clinic','life-pharmacy','life-ward']){const p=resolveLifeTarget(life,id).position;assert.ok(navigation.walkable(p,{flags:[]}),id);const route=traverse(from,p,{flags:[]},`temporary ${id}`);assert.ok(route.length<24,'a first-day service must not send the newcomer across town');from=p;}
    life.v61.tutorial.servicePhase='nursery';from={x:-79,z:18};
    for(const id of ['life-clinic','life-ward','life-builder','life-warmhouse','life-home']){const p=resolveLifeTarget(life,id).position;assert.ok(navigation.walkable(p,{flags:[]}),id);traverse(from,p,{flags:[]},`onsite ${id}`);}
    assert.equal(navigation.buildings.find(b=>b.id==='life-clinic').x,permanent.x);
});

test('five new regions are real extensions of the existing five-region world', () => {
    assert.deepEqual(V4_WORLD_BOUNDS, { minX: -140, maxX: 140, minZ: -190, maxZ: 110 });
    assert.equal(WORLD_V4_REGIONS.length, 10);
    assert.equal(new Set(WORLD_V4_TARGETS.map(target => target.id)).size, WORLD_V4_TARGETS.length);
    for (const region of LIFE_REGIONS) {
        assert.equal(v4RegionAt(region.center), region.id);
        assert.ok(WORLD_V4_REGIONS.some(item => item.id === region.id));
        const goal = navigation.nearestWalkable(region.entry, { flags: [] }, 2);
        assert.ok(goal, `${region.id}: sealed entry`); traverse(camp, goal, { flags: [] }, region.id);
    }
    assert.ok((280 * 300) / (144 * 195) > 2.9);
});

test('every life workpoint is reachable on foot and by vehicle without repairing any old bridge', () => {
    let samples = 0;
    for (const driving of [false, true]) for (const target of LIFE_TARGETS) {
        const state = { flags: [], driving };
        assert.ok(navigation.walkable(target.position, state), `${target.id}: front workpoint obstructed`);
        samples += traverse(camp, target.position, state, `${target.id}/${driving ? 'vehicle' : 'walking'}`).samples;
        // Returning from new content is also possible: no one-way transitions or implicit teleports.
        samples += traverse(target.position, camp, state, `${target.id}/return`).samples;
    }
    assert.ok(samples > 20000);
});

test('town has a rendered bridge crossing and pharmacies retain clear entries', () => {
    assert.ok(V4_STREAM_CROSSINGS.includes(23));
    const river = v4RiverX(23), state = { flags: [], driving: true };
    assert.ok(navigation.clearSegment({ x: river - 6, z: 23 }, { x: river + 6, z: 23 }, state));
    for (const id of ['life-clinic', 'life-pharmacy', 'life-builder', 'life-market']) {
        const target = LIFE_TARGETS.find(item => item.id === id), building = navigation.buildings.find(item => item.id === id);
        assert.ok(building && target);
        assert.ok(Math.abs(target.position.x - building.x) >= building.width * .5 + 1.42 || Math.abs(target.position.z - building.z) >= building.depth * .5 + 1.42);
    }
});

test('wetland bridge construction has a real water gap, a legal detour and a completed shortcut', () => {
    const near = { x: V4_LIFE_BRIDGE.x, z: V4_LIFE_BRIDGE.z + 4.6 }, far = { x: V4_LIFE_BRIDGE.x, z: V4_LIFE_BRIDGE.z - 4.6 };
    assert.ok(v4Water(V4_LIFE_CHANNEL));
    for (const driving of [false, true]) {
        const unfinished = { flags: [], driving }, complete = { flags: [V4_LIFE_BRIDGE.flag], driving };
        assert.equal(navigation.walkable(V4_LIFE_CHANNEL, unfinished), false);
        assert.equal(navigation.clearSegment(near, far, unfinished), false);
        const bypass = traverse(near, far, unfinished, 'wetland construction bypass');
        assert.ok(bypass.length > v4Distance(near, far) + 5);
        assert.ok(navigation.walkable(V4_LIFE_CHANNEL, complete));
        assert.ok(navigation.clearSegment(near, far, complete));
        const built = traverse(near, far, complete, 'completed wetland bridge');
        assert.equal(built.path.length, 1);
        assert.ok(built.length < bypass.length);
    }
});

test('saved coordinates remain legal outside the old rectangle; all four new world edges stop movement', () => {
    const saved = LIFE_TARGETS.filter(target => ['town', 'nursery', 'wetland', 'orchard', 'garden'].includes(target.region)).map(target => ({ player: target.position, vehicle: target.position, driving: false }));
    const restored = JSON.parse(JSON.stringify(saved));
    assert.ok(restored.some(snapshot => Math.abs(snapshot.player.x) > 72));
    assert.ok(restored.some(snapshot => snapshot.player.z > 60));
    for (const snapshot of restored) {
        assert.deepEqual(navigation.nearestWalkable(snapshot.player, { flags: [] }, 1.6), snapshot.player);
        assert.deepEqual(navigation.nearestWalkable(snapshot.vehicle, { flags: [], driving: true }, 1.6), snapshot.vehicle);
        traverse(snapshot.player, camp, { flags: [] }, 'restored life position');
    }
    for (const point of [{ x: -141, z: 0 }, { x: 141, z: 0 }, { x: 0, z: -191 }, { x: 0, z: 111 }, { x: Infinity, z: 0 }]) {
        assert.equal(navigation.walkable(point, { flags: [] }), false);
        assert.equal(navigation.walkable(point, { flags: [], driving: true }), false);
        assert.equal(navigation.path(camp, point, { flags: [] }), null);
    }
});

test('old-world story destinations remain connected from the expanded outskirts', () => {
    const start = LIFE_TARGETS.find(target => target.id === 'life-ledger').position;
    for (const id of ['camp-rabbit', 'forest-monkey', 'canopy-high-crate', 'cove-penguin', 'beacon-entry']) {
        const target = WORLD_V4_TARGETS.find(item => item.id === id), state = { flags: [] };
        const goal = navigation.nearestWalkable(target.position, state, 3.2); assert.ok(goal);
        traverse(start, goal, state, `legacy ${id}`);
    }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { registerHooks } from 'node:module';

const scripts = new URL('../../assets/scripts/', import.meta.url).href;
const hook = registerHooks({ resolve(specifier, context, next) {
    return next(context.parentURL?.startsWith(scripts) && specifier.startsWith('.') && !/\.[a-z]+$/.test(specifier) ? specifier + '.ts' : specifier, context);
} });
const core = await import('../../assets/scripts/world/life/LifeCore.ts');
const content = await import('../../assets/scripts/world/life/LifeContent.ts');
const locations = await import('../../assets/scripts/world/life/LifeLocations.ts');
hook.deregister();

function freeze(value) { if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(freeze); Object.freeze(value); } return value; }
const initial = () => ({ life: core.createLifeState({legacy:true}), coins: 0, parts: 0 });
const at = id => ({ position: { ...locations.getLifeTarget(id).position }, driving: false });
function act(snapshot, action, targetId, context) { return core.reduceLife(freeze(snapshot.life), action, context || at(targetId), { coins: snapshot.coins, parts: snapshot.parts }); }
function success(snapshot, action, targetId, context) {
    const before = JSON.stringify(snapshot), result = act(snapshot, action, targetId, context);
    assert.equal(result.ok, true, `${JSON.stringify(action)}: ${result.message}`);
    assert.equal(JSON.stringify(snapshot), before, 'input state and shared wallet must remain immutable');
    assert.ok(core.isLifeState(result.life), result.message);
    assert.ok(result.coins >= 0 && result.parts >= 0);
    return result;
}
function next(snapshot, choice) {
    const objective = core.getLifeObjective(snapshot.life); assert.ok(objective);
    return success(snapshot, { type: 'step', stepId: objective.step.id, ...(objective.step.choices ? { choice: choice || objective.step.choices[0].id } : {}) }, objective.step.targetId);
}
function before(id, choices = {}) {
    let snapshot = initial(), guard = 0;
    while (core.getLifeObjective(snapshot.life)?.step.id !== id && guard++ < 60) {
        const objective = core.getLifeObjective(snapshot.life); assert.ok(objective, id);
        snapshot = next(snapshot, choices[objective.step.id]);
    }
    assert.equal(core.getLifeObjective(snapshot.life)?.step.id, id);
    return snapshot;
}
let completed;
function full() {
    if (!completed) {
        let snapshot = initial(), count = 0;
        while (core.getLifeObjective(snapshot.life)) { snapshot = next(snapshot); assert.ok(++count <= 51); }
        assert.equal(count, 51); completed = snapshot;
    }
    return structuredClone(completed);
}
function unchanged(snapshot, result) {
    assert.equal(result.ok, false); assert.deepEqual(result.life, snapshot.life);
    assert.equal(result.coins, snapshot.coins); assert.equal(result.parts, snapshot.parts); assert.deepEqual(result.events, []);
    assert.ok(result.message.length > 5);
}

test('life content is a finite 17-chapter/51-step story with real mapped places, distinct processes and three finite side stories', () => {
    assert.equal(content.LIFE_CHAPTERS.length, 17);
    const steps = content.LIFE_CHAPTERS.flatMap(chapter => chapter.steps);
    assert.equal(steps.length, 51); assert.equal(new Set(steps.map(step => step.id)).size, 51);
    assert.equal(content.LIFE_SIDE_QUESTS.length, 3);
    assert.ok(new Set(steps.map(step => step.operation.type)).size >= 15);
    for (const step of [...steps, ...content.LIFE_SIDE_QUESTS.flatMap(quest => quest.steps)]) {
        assert.ok(locations.getLifeTarget(step.targetId), step.id);
        for (const field of ['label', 'verb', 'npc', 'dialogue', 'description', 'outcome']) assert.ok(step[field]?.length, `${step.id}/${field}`);
    }
    assert.deepEqual(content.LIFE_ANIMALS.map(animal => animal.species), ['rabbit', 'monkey', 'penguin']);
});

test('the whole life story completes from zero coins and parts without resetting, advertisements, rescue progress, or real-time waiting', () => {
    const result = full();
    assert.equal(core.getLifeObjective(result.life), null); assert.equal(result.life.completedSteps.length, 51);
    assert.equal(result.life.day, 2); assert.equal(result.coins, 219); assert.equal(result.parts, 43);
    assert.ok(Object.values(result.life.buildings).every(building => building.complete));
    assert.ok(Object.values(result.life.animals).every(animal => animal.health === 'healthy' && animal.growth > 0));
    assert.equal(result.life.animals.rabbit.locationId, 'life-home');
    assert.equal(result.life.animals.monkey.locationId, 'life-orchard');
    assert.equal(result.life.animals.penguin.locationId, 'life-pool');
    assert.equal(result.life.business.openDays, 2); assert.equal(result.life.crops.harvests, 1);
    unchanged(result, act(result, { type: 'step', stepId: 'life-51-our-park' }, 'life-observation'));
});

test('every available construction, staff, visiting and debt choice remains a playable complete branch', () => {
    for (const placement of ['sheltered', 'near-care']) for (const role of ['care', 'clean', 'guide']) for (const policy of ['quiet', 'guided']) {
        let snapshot = initial();
        const choices = { 'life-11-floor': placement, 'life-37-staff': role, 'life-40-policy': policy, 'life-42-event': policy, 'life-50-ledger': 'reserve' };
        while (core.getLifeObjective(snapshot.life)) {
            const objective = core.getLifeObjective(snapshot.life); snapshot = next(snapshot, choices[objective.step.id]);
        }
        assert.equal(snapshot.life.buildings.warmhouse.placement, placement);
        assert.equal(snapshot.life.staff.role, role); assert.equal(snapshot.life.business.policy, policy);
        assert.equal(snapshot.life.choices['life-50-ledger'], 'reserve');
    }
});

test('actions require a finite actual location and parking; invalid choices and future checkpoints are atomic', () => {
    const snapshot = initial();
    unchanged(snapshot, act(snapshot, { type: 'step', stepId: 'life-01-handbook' }, 'life-arrival', { position: { x: 1000, z: 1000 } }));
    unchanged(snapshot, act(snapshot, { type: 'step', stepId: 'life-01-handbook' }, 'life-arrival', { ...at('life-arrival'), driving: true }));
    unchanged(snapshot, act(snapshot, { type: 'step', stepId: 'life-01-handbook' }, 'life-arrival', { position: { x: NaN, z: 0 } }));
    unchanged(snapshot, act(snapshot, { type: 'step', stepId: 'life-51-our-park' }, 'life-observation'));
    const choice = before('life-11-floor');
    unchanged(choice, act(choice, { type: 'step', stepId: 'life-11-floor', choice: 'invented' }, 'life-warmhouse'));
});

test('medicine needs a prescription, a physical purchase, a completed ward, real consumption, observation and a later clinical review', () => {
    let snapshot = next(initial());
    unchanged(snapshot, act(snapshot, { type: 'buy', itemId: 'medicine' }, 'life-pharmacy'));
    snapshot = before('life-04-buy-medicine');
    unchanged(snapshot, act(snapshot, { type: 'buy', itemId: 'medicine' }, 'life-arrival'));
    const beforeCoins = snapshot.coins;
    snapshot = success(snapshot, { type: 'buy', itemId: 'medicine' }, 'life-pharmacy');
    assert.equal(snapshot.coins, beforeCoins - 24); assert.equal(snapshot.life.inventory.medicine, 1);
    assert.equal(core.getLifeObjective(snapshot.life).step.id, 'life-05-bedding', 'a real shop purchase satisfies the matching current objective');
    unchanged(snapshot, act(snapshot, { type: 'buy', itemId: 'medicine' }, 'life-pharmacy'));
    unchanged(snapshot, act(snapshot, { type: 'care', animalId: 'rabbit', kind: 'treat' }, 'life-ward'));
    snapshot = next(next(next(snapshot)));
    assert.equal(core.getLifeObjective(snapshot.life).step.id, 'life-08-treat');
    snapshot = success(snapshot, { type: 'care', animalId: 'rabbit', kind: 'treat' }, 'life-ward');
    assert.equal(snapshot.life.inventory.medicine, 0); assert.equal(snapshot.life.animals.rabbit.health, 'recovering');
    unchanged(snapshot, act(snapshot, { type: 'care', animalId: 'rabbit', kind: 'treat' }, 'life-ward'));
    unchanged(snapshot, act(snapshot, { type: 'care', animalId: 'rabbit', kind: 'recheck' }, 'life-clinic'));
    snapshot = success(snapshot, { type: 'care', animalId: 'rabbit', kind: 'observe' }, 'life-ward');
    unchanged(snapshot, act(snapshot, { type: 'care', animalId: 'rabbit', kind: 'recheck' }, 'life-clinic'));
    while (core.getLifeObjective(snapshot.life).step.id !== 'life-13-recheck') snapshot = next(snapshot);
    snapshot = success(snapshot, { type: 'care', animalId: 'rabbit', kind: 'recheck' }, 'life-clinic');
    assert.equal(snapshot.life.animals.rabbit.health, 'healthy'); assert.equal(snapshot.life.inventory.medicine, 0);
});

test('construction consumes purchased materials stage by stage, never refunds on replay, and preserves partial work', () => {
    let snapshot = before('life-10-timber'), coins = snapshot.coins;
    for (let i = 0; i < 8; i++) snapshot = success(snapshot, { type: 'buy', itemId: 'timber' }, 'life-builder');
    assert.equal(snapshot.coins, coins - 32); assert.equal(snapshot.life.inventory.timber, 8);
    assert.equal(core.getLifeObjective(snapshot.life).step.id, 'life-11-floor');
    coins = snapshot.coins;
    snapshot = success(snapshot, { type: 'build', buildingId: 'warmhouse', choice: 'near-care' }, 'life-warmhouse');
    assert.equal(snapshot.life.inventory.timber, 6); assert.equal(snapshot.coins, coins - 6);
    assert.deepEqual(snapshot.life.buildings.warmhouse, { stage: 1, complete: false, placement: 'near-care' });
    assert.equal(snapshot.life.choices['life-11-floor'], 'near-care');
    const restored = { ...snapshot, life: JSON.parse(JSON.stringify(snapshot.life)) };
    unchanged(restored, act(restored, { type: 'step', stepId: 'life-11-floor', choice: 'near-care' }, 'life-warmhouse'));
    const poor = { ...restored, coins: 0, parts: 0 };
    unchanged(poor, act(poor, { type: 'build', buildingId: 'warmhouse' }, 'life-warmhouse'));
    snapshot = next(restored);
    assert.equal(snapshot.life.inventory.timber, 4); assert.equal(snapshot.life.buildings.warmhouse.complete, true);
    unchanged(snapshot, act(snapshot, { type: 'build', buildingId: 'warmhouse' }, 'life-warmhouse'));
});

test('actual farming follows seed, water, meaningful progress, harvest, and consuming the produce', () => {
    let snapshot = before('life-29-plant');
    unchanged(snapshot, act(snapshot, { type: 'harvest' }, 'life-garden'));
    snapshot = success(snapshot, { type: 'plant' }, 'life-garden');
    assert.equal(snapshot.life.inventory.seeds, 0); assert.equal(snapshot.life.crops.status, 'planted');
    snapshot = success(snapshot, { type: 'water' }, 'life-garden');
    assert.equal(snapshot.life.crops.growth, 0); assert.equal(snapshot.life.inventory.water, 2);
    unchanged(snapshot, act(snapshot, { type: 'water' }, 'life-garden'));
    unchanged(snapshot, act(snapshot, { type: 'harvest' }, 'life-garden'));
    const shopping = success(snapshot, { type: 'buy', itemId: 'water' }, 'life-market');
    assert.equal(shopping.life.crops.growth, 0, 'buying unnecessary water is not an action-growth exploit');
    snapshot = next(next(next(shopping)));
    assert.equal(snapshot.life.crops.status, 'ready');
    snapshot = success(snapshot, { type: 'harvest' }, 'life-garden');
    assert.equal(snapshot.life.inventory.vegetables, 3); assert.equal(snapshot.life.inventory.seeds, 1);
    snapshot = next(snapshot);
    assert.equal(snapshot.life.inventory.vegetables, 2); assert.ok(snapshot.life.flags.includes('homegrown-fed'));
    unchanged(snapshot, act(snapshot, { type: 'harvest' }, 'life-garden'));
});

test('daily care, refill and visitor settlement cannot be replayed, and rest does not manufacture disease or advance the story', () => {
    let snapshot = full();
    unchanged(snapshot, act(snapshot, { type: 'open' }, 'life-gate'));
    snapshot = success(snapshot, { type: 'refill' }, 'life-water');
    unchanged(snapshot, act(snapshot, { type: 'refill' }, 'life-water'));
    const beforeDay = snapshot.life.day, beforeCompleted = [...snapshot.life.completedSteps], health = Object.fromEntries(Object.entries(snapshot.life.animals).map(([id, animal]) => [id, animal.health]));
    snapshot = success(snapshot, { type: 'rest' }, 'life-ledger');
    assert.equal(snapshot.life.day, beforeDay + 1); assert.deepEqual(snapshot.life.completedSteps, beforeCompleted);
    assert.deepEqual(Object.fromEntries(Object.entries(snapshot.life.animals).map(([id, animal]) => [id, animal.health])), health);
    const coins = snapshot.coins; snapshot = success(snapshot, { type: 'open' }, 'life-gate'); assert.ok(snapshot.coins > coins);
    unchanged(snapshot, act(snapshot, { type: 'open' }, 'life-gate'));
    snapshot = success(snapshot, { type: 'care', animalId: 'rabbit', kind: 'play' }, 'life-home');
    unchanged(snapshot, act(snapshot, { type: 'care', animalId: 'rabbit', kind: 'play' }, 'life-home'));
    unchanged(snapshot, act(snapshot, { type: 'care', animalId: 'penguin', kind: 'play' }, 'life-home'));
});

test('emergency prescription credit is one concrete delivery with durable debt, and grants cannot be repeated', () => {
    let snapshot = { ...before('life-04-buy-medicine'), coins: 0, parts: 0 };
    unchanged(snapshot, act(snapshot, { type: 'buy', itemId: 'medicine' }, 'life-pharmacy'));
    snapshot = success(snapshot, { type: 'aid', kind: 'credit' }, 'life-pharmacy');
    assert.equal(snapshot.coins, 0); assert.equal(snapshot.life.inventory.medicine, 1); assert.equal(snapshot.life.aid.debt, 24);
    assert.equal(core.getLifeObjective(snapshot.life).step.id, 'life-05-bedding');
    unchanged(snapshot, act(snapshot, { type: 'aid', kind: 'credit' }, 'life-pharmacy'));
    snapshot = success(snapshot, { type: 'aid' }, 'life-arrival');
    assert.equal(snapshot.coins, 120); assert.equal(snapshot.parts, 12);
    unchanged(snapshot, act(snapshot, { type: 'aid', kind: 'grant' }, 'life-arrival'));
    snapshot = success(snapshot, { type: 'repay', amount: 12 }, 'life-ledger');
    assert.equal(snapshot.life.aid.debt, 12); assert.equal(snapshot.coins, 108);
    snapshot = success(snapshot, { type: 'repay' }, 'life-ledger'); assert.equal(snapshot.life.aid.debt, 0);
    unchanged(snapshot, act(snapshot, { type: 'repay' }, 'life-ledger'));
});

test('last-resort assistance repairs the exact blocked construction without creating repeatable income', () => {
    let snapshot = before('life-12-roof');
    const copy = structuredClone(snapshot); copy.coins = 0; copy.parts = 0; copy.life.inventory.timber = 0;
    snapshot = success(copy, { type: 'aid', kind: 'supplies' }, 'life-arrival');
    assert.equal(snapshot.coins, 8); assert.equal(snapshot.parts, 1); assert.equal(snapshot.life.inventory.timber, 2);
    unchanged(snapshot, act(snapshot, { type: 'aid', kind: 'supplies' }, 'life-arrival'));
    snapshot = next(snapshot); assert.equal(snapshot.life.buildings.warmhouse.complete, true);
    assert.ok(snapshot.life.aid.assistedSteps.includes('life-12-roof'));
});

test('three side stories change distinct places and yield exactly one reward each', () => {
    let snapshot = full();
    for (const quest of content.LIFE_SIDE_QUESTS) {
        const beforeCoins = snapshot.coins, beforeParts = snapshot.parts;
        for (const step of quest.steps) snapshot = success(snapshot, { type: 'side', questId: quest.id, ...(step.choices ? { choice: step.choices.at(-1).id } : {}) }, step.targetId);
        assert.equal(snapshot.life.sideQuests[quest.id].completed, true);
        assert.equal(snapshot.coins, beforeCoins + quest.reward.coins); assert.equal(snapshot.parts, beforeParts + quest.reward.parts);
        unchanged(snapshot, act(snapshot, { type: 'side', questId: quest.id }, quest.steps.at(-1).targetId));
    }
    for (const flag of ['bell-placed', 'cabinet-installed', 'school-map']) assert.ok(snapshot.life.flags.includes(flag));
    assert.equal(snapshot.life.completedSteps.length, 51, 'side quests do not rewind or replace the main story');
});

test('finite visitor events are handled once and do not manufacture coins or reset every day', () => {
    let snapshot = full();
    const firstCoins = snapshot.coins;
    snapshot = success(snapshot, { type: 'event', choice: 'quiet' }, 'life-visitors');
    assert.equal(snapshot.coins, firstCoins);
    unchanged(snapshot, act(snapshot, { type: 'event', choice: 'quiet' }, 'life-visitors'));
    assert.equal(snapshot.life.business.resolvedEvents.length, 2);
});

test('strict saved-state validation rejects unsupported, corrupted or mismatched additions without replacing the original', () => {
    const seed = full();
    const mutations = [
        state => state.version = 999,
        state => state.inventory.unknownMedicine = 999,
        state => state.inventory.medicine = -1,
        state => state.purchases.timber = NaN,
        state => state.chapterIndex = -1,
        state => state.completedSteps[0] = 'life-51-our-park',
        state => state.animals.rabbit.stage = 'grown',
        state => state.animals.rabbit.treatmentStage = 0,
        state => state.animals.penguin.locationId = 'invented-place',
        state => state.buildings.bridge.complete = false,
        state => state.crops.status = 'ready',
        state => state.staff.lastServiceDay = state.day + 1,
        state => state.business.lastOpenDay = state.day + 1,
        state => state.aid.debt = 99,
        state => state.flags.push('invented-unlock'),
        state => state.choices.unknownStep = 'invented-choice',
        state => state.sideQuests['old-cabinet'].completed = true,
    ];
    for (const mutate of mutations) {
        const life = structuredClone(seed.life); mutate(life); assert.equal(core.isLifeState(life), false, String(mutate));
        const result = core.reduceLife(life, { type: 'rest' }, at('life-ledger'), seed);
        assert.equal(result.ok, false); assert.equal(result.life, life, 'an invalid save is protected verbatim instead of silently reset');
        assert.equal(result.coins, seed.coins);
    }
});

test('invalid quantities and unsupported actions are atomic, while objective queries return detached definitions', () => {
    const snapshot = before('life-10-timber');
    for (const quantity of [0, -1, 0.5, 21, NaN, Infinity]) unchanged(snapshot, act(snapshot, { type: 'buy', itemId: 'timber', quantity }, 'life-builder'));
    for (const itemId of ['missing', '__proto__', 'constructor', 'vegetables']) unchanged(snapshot, act(snapshot, { type: 'buy', itemId }, 'life-builder'));
    unchanged(snapshot, act(snapshot, { type: 'invented' }, 'life-arrival'));
    const objective = core.getLifeObjective(snapshot.life); objective.step.label = 'corrupted'; objective.chapter.reward.coins = 999999;
    const fresh = core.getLifeObjective(snapshot.life);
    assert.notEqual(fresh.step.label, 'corrupted'); assert.equal(fresh.chapter.reward.coins, 18);
});

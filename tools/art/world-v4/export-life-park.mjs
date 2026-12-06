/** Actual runtime life-world meshes/cameras. Offline QA only, never an in-game illustration backdrop. */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { runtime } from './mesh-runtime.mjs';
import { moduleId } from '../../preview/compiler.mjs';

const output = resolve(process.argv[2] || '../r6-world-evidence'); mkdirSync(output, { recursive: true });
const requested = process.argv[3] || 'all';
const viewport = { width: Number(process.env.WORLD_RENDER_WIDTH || 390), height: Number(process.env.WORLD_RENDER_HEIGHT || 844) };
const h = runtime(), view = new h.WorldV4View(h.scene);
const core = h.load(moduleId('world/life/LifeCore.ts'));
const service = h.load(moduleId('world/life/LifeServicePoints.ts'));
const base = { storyCompleted: 0, pets: [], companions: [], levels: {}, flags: [] };
const sourceFiles = ['world/life/LifeParkGeometry.ts', 'world/life/LifeCareGeometry.ts', 'world/life/LifeScenery.ts', 'world/life/LifeWorldFeedback.ts', 'world/v4/WorldV4View.ts', 'world/v4/WorldV4Models.ts', 'world/v4/WorldV4Geometry.ts', 'world/v4/WorldV4Navigation.ts', 'world/v42/ReferenceSurface.ts'];
const sourceIdentity = Object.fromEntries(sourceFiles.map(path => [path, createHash('sha256').update(readFileSync('assets/scripts/' + path)).digest('hex')]));

function before(id) {
    let s = { life: core.createLifeState(), coins: 180, parts: 30 }, guard = 0;
    const act = (action, targetId) => {
        const result = core.reduceLife(s.life, action, { position: service.resolveLifeTarget(s.life, targetId).position }, s);
        if (!result.ok) throw new Error(result.message); s = result;
    };
    while (core.getLifeObjective(s.life)?.step.id !== id && core.getLifeObjective(s.life)) {
        if (++guard > 60) throw new Error('Life walkthrough did not terminate');
        const step = core.getLifeObjective(s.life).step;
        if (step.id === 'life-03-diagnose') for (const cue of ['cold', 'dry', 'quiet']) act({ type: 'inspect', cue }, 'life-clinic');
        if (step.id === 'life-09-observe') {
            act({ type: 'tutorial', event: 'shuttle' }, 'life-ward');
            for (let i = 0; i < 2; i++) act({ type: 'tutorial', event: 'clear-ground' }, 'life-warmhouse');
            act({ type: 'tutorial', event: 'preview-house' }, 'life-warmhouse');
        }
        if (step.id === 'life-34-harvest') {
            for (let i = 0; i < 2; i++) act({ type: 'first-harvest', kind: 'pick' }, 'life-garden');
            for (const [bundle, destination] of ['bowl', 'supply'].entries()) act({ type: 'first-harvest', kind: 'place', bundle, destination }, 'life-garden');
            act({ type: 'first-harvest', kind: 'confirm' }, 'life-garden'); continue;
        }
        act({ type: 'step', stepId: step.id, ...(step.choices ? { choice: step.choices[0].id } : {}) }, step.targetId);
    }
    return s;
}

function snapshot(name, state, player, pose, scope, preview) {
    view.previewLifeHouse(null);
    view.setProgress({ ...base, life: state.life });
    if (player) {
        if (!view.restoreSpatial({ player, vehicle: { x: 0, z: 37 }, driving: false })) throw new Error('Inspection must use a legal standing position');
        view.setCameraPose(pose);
    } else { view.setCameraLocked(true); if (!view.frameFreshArrival()) throw new Error('Fresh framing was not applied'); }
    view.setObjective(core.getLifeObjective(state.life)?.step || null);
    if (preview) view.previewLifeHouse(preview);
    for (let i = 0; i < 60; i++) view.update(.1);
    const nodes = [], meshes = [], meshIds = new Map();
    function add(node, parent = -1, active = true) {
        if (!node.isValid) return;
        const id = nodes.length, visible = active && node.active, renderer = node.components.find(c => c instanceof h.cc.MeshRenderer);
        let meshId = -1;
        if (renderer?.mesh && visible) {
            if (!meshIds.has(renderer.mesh)) {
                meshIds.set(renderer.mesh, meshes.length); const d = renderer.mesh.geometry;
                meshes.push({ positions: d.positions.map(v => Math.round(v * 1e5) / 1e5), normals: d.normals.map(v => Math.round(v * 1e5) / 1e5), uvs: d.uvs?.map(v => Math.round(v * 1e5) / 1e5), colors: d.colors.map(v => Math.round(v * 1e4) / 1e4), indices: d.indices, transparent: renderer.material?.info?.technique === 1, surface: renderer.material?.props?.colorScale || { x: .86, y: .12, z: 0 } });
            }
            meshId = meshIds.get(renderer.mesh);
        }
        nodes.push({ name: node.name, parent, mesh: meshId, position: node.position, rotation: node.eulerAngles, scale: node.scale || { x: 1, y: 1, z: 1 }, visible });
        for (const child of node.children) add(child, id, visible);
    }
    add(h.scene);
    const cameras = [{ name, position: { ...view.cameraNode.position }, target: { ...view.cameraNode.lookTarget }, fov: view.camera.fov }];
    const metadata = { scope: 'Offline actual runtime-generated 3D meshes; not a Cocos/GPU screenshot', inspectionScope: scope, engine: 'Cocos Creator 3.8.8', sourceIdentity, viewport, inspectionProgress: state, inspectionSpatial: view.getSpatial(), cameraPose: view.getCameraPose(), stats: view.meshStats, cameras, lighting: h.load(moduleId('world/v42/ReferenceSurface.ts')).REFERENCE_LIGHTING, atlas: resolve('assets/resources/world-v42/surface-atlas.jpg'), grass: resolve('assets/resources/world-v42/grass-ground.jpg') };
    writeFileSync(resolve(output, name + '.json'), JSON.stringify({ ...metadata, nodes, meshes }));
    writeFileSync(resolve(output, name + '.state.json'), JSON.stringify(metadata, null, 2));
    console.log(JSON.stringify({ name, nodes: nodes.length, meshBuffers: meshes.length, camera: cameras[0], lifeSteps: state.life.completedSteps.length }));
}
if (requested === 'all' || requested === 'arrival') snapshot('01_fresh_arrival_actual_mesh', before('life-01-handbook'), null, null, 'Actual fresh park state and one-time default framing. No player relocation.');
if (requested === 'all' || requested === 'rabbit') snapshot('02_rabbit_care_actual_mesh', before('life-02-rabbit'), { x: -23.2, z: 11.8 }, { yaw: -14, pitch: 35, zoom: .68, locked: false }, 'Real state after handbook; legal inspection position beside the first rabbit shelter. Player position is explicitly chosen for art QA, not claimed as first spawn.');
if (requested === 'all' || requested === 'placement') snapshot('03_house_preview_actual_mesh', before('life-11-floor'), { x: -98.2, z: 37.0 }, { yaw: -12, pitch: 35, zoom: .74, locked: false }, 'Real pre-construction state after ten saved steps; actual full house preview at the navigation site, sheltered orientation.', 'sheltered');
if (requested === 'all' || requested === 'garden') snapshot('04_visitor_gate_actual_mesh', before(null), { x: 1.8, z: 89 }, { yaw: -7, pitch: 32, zoom: .78, locked: false }, 'Completed 51-step life ledger; actual saved visitor gate and visitor/staff state. Inspection position uses the real walkable entrance path.');
view.destroy();

import assert from 'node:assert/strict';
import test from 'node:test';
import { buildLifeCareBed, buildLifeClinicCanopy, buildLifeMedicalCart, buildLifeWardMedicalTrim, buildLifeCourtyardPaving } from '../../assets/scripts/world/life/LifeCareGeometry.ts';
import { createLifeState } from '../../assets/scripts/world/life/LifeCore.ts';
import { runtime } from '../../tools/art/world-v4/mesh-runtime.mjs';

// Geometric/navigation boundaries, not renderer screenshots or phone performance tests.
function bounds(geometry) {
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<geometry.data.positions.length;i++) {const axis=i%3,n=geometry.data.positions[i];lo[axis]=Math.min(lo[axis],n);hi[axis]=Math.max(hi[axis],n);}
    return {lo,hi};
}
function inspect(geometry) {
    const {positions:p,normals:n,colors:c,indices}=geometry.data;
    assert.equal(p.length,n.length);assert.equal(c.length,p.length/3*4);
    assert.ok(p.every(Number.isFinite));assert.ok(n.every(Number.isFinite));
    assert.ok(c.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
    assert.ok(p.length/3<65536,'one portable indexed mesh per prop');
    for(let i=0;i<indices.length;i+=3) {
        const [a,b,d]=indices.slice(i,i+3).map(v=>{assert.ok(Number.isInteger(v)&&v>=0&&v<p.length/3);return v*3;});
        const u=[p[b]-p[a],p[b+1]-p[a+1],p[b+2]-p[a+2]],v=[p[d]-p[a],p[d+1]-p[a+1],p[d+2]-p[a+2]];
        const face=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
        if(Math.hypot(...face)<1e-9)continue;
        const normal=[n[a]+n[b]+n[d],n[a+1]+n[b+1]+n[d+1],n[a+2]+n[b+2]+n[d+2]];
        assert.ok(face.reduce((sum,value,axis)=>sum+value*normal[axis],0)>0,'visible triangles retain outward winding');
    }
}
test('care props keep the original floor footprints and leave the consultation doorway open',()=>{
    const bed=buildLifeCareBed(),cart=buildLifeMedicalCart(),canopy=buildLifeClinicCanopy(),trim=buildLifeWardMedicalTrim();
    for(const shape of [bed,cart,canopy,trim])inspect(shape);
    const b=bounds(bed),c=bounds(cart);
    assert.ok(b.lo[0]>=-1.025&&b.hi[0]<=1.025&&b.lo[2]>=-.85&&b.hi[2]<=.85,'new posts and inset stair stay within the former bed');
    assert.ok(c.lo[0]>=-.65&&c.hi[0]<=.65&&c.lo[2]>=-.4&&c.hi[2]<=.4,'medical cart stays inside the former record table');
    const p=canopy.data.positions;
    for(let i=0;i<p.length;i+=3)if(p[i+1]<2.20)
        assert.ok(Math.abs(Math.abs(p[i])-1.45)<=.04501&&Math.abs(Math.abs(p[i+2])-.9)<=.04501,'only the four original posts enter the walk-height volume');
    assert.ok(bounds(trim).lo[1]>2.59,'medical signs/awning do not fill the existing cottage door');
});

test('courtyard paving is flush with the actual sloped ground, without adding steps to navigation',()=>{
    const ground=(x,z)=>.14*Math.sin(x*.1)*Math.cos(z*.09);
    const paving=buildLifeCourtyardPaving([{x:-82,z:14.2},{x:-82,z:24},{x:-94,z:24},{x:-94,z:42.2}],ground);
    inspect(paving);
    const p=paving.data.positions;
    for(let i=0;i<p.length;i+=3)assert.ok(p[i+1]-ground(p[i],p[i+2])>=.00899&&p[i+1]-ground(p[i],p[i+2])<=.01201);
    for(let i=1;i<paving.data.normals.length;i+=3)assert.ok(paving.data.normals[i]>.99,'paving faces remain visible from above with normal back-face culling');
});

test('camp and nursery render the same bed while service transitions retain their real targets and routes',()=>{
    const h=runtime(),view=new h.WorldV4View(h.scene),life=createLifeState();
    const progress={storyCompleted:0,pets:[],companions:[],levels:{},flags:[],life};
    const visible=node=>node&&node.active&&(!node.parent||visible(node.parent));
    const named=name=>h.nodes.find(node=>node.isValid&&node.name===name);
    const geometry=node=>node.components.find(component=>component.mesh)?.mesh.geometry;
    try {
        life.buildings.ward.complete=true;life.buildings.ward.stage=3;
        life.animals.rabbit.locationId='life-ward';life.animals.rabbit.rescued=true;life.animals.rabbit.health='recovering';
        life.v61.tutorial.servicePhase='camp';
        let saved=JSON.stringify(life);view.setProgress(progress);
        assert.ok(view.restoreSpatial({player:{x:-29,z:17},vehicle:{x:0,z:37},driving:false}));view.update(.2);
        assert.equal(JSON.stringify(life),saved,'care rendering cannot mutate saved progression');
        const camp=named('TemporaryDryCareBed');assert.ok(visible(camp));
        assert.deepEqual({...view.getTarget('life-ward').position},{x:-31,z:14});

        life.v61.tutorial.servicePhase='nursery';saved=JSON.stringify(life);view.setProgress(progress);
        assert.ok(view.restoreSpatial({player:{x:-82,z:24},vehicle:{x:-62,z:24},driving:false}));view.update(.2);
        const nursery=named('QuietIsolationBed');assert.ok(visible(nursery));assert.ok(!visible(camp));
        assert.deepEqual(geometry(nursery),geometry(camp),'moving the care service does not change the reference bed');
        assert.ok(visible(named('WardMedicalDoorSignAndAwning')));assert.ok(visible(named('DoctorMobileMedicineCart')));
        assert.deepEqual({...view.getTarget('life-clinic').position},{x:-79,z:17});
        for(const id of ['life-ward','life-clinic','life-warmhouse']) {
            const target=view.getTarget(id).position;
            assert.ok(view.navigation.walkable(target,{flags:[]}));
            assert.ok(view.navigation.path({x:-82,z:24},target,{flags:[]}),id+' retains its legal approach');
        }
        assert.equal(JSON.stringify(life),saved,'nursery decor is a read-only projection');
        life.buildings.ward.complete=false;view.setProgress(progress);
        assert.ok(!visible(nursery));assert.ok(!visible(named('WardMedicalDoorSignAndAwning')),'clinic trim cannot float over an unfinished ward');
    } finally {view.destroy();}
    assert.equal(view.factory.bufferStats().uniqueMeshes,0,'new care meshes release with the owning region and scene');
});

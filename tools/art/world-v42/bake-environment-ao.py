"""Bake geometric visibility from production prototype buffers. No scene lights or concept images."""
import json,sys,math,base64,hashlib,pathlib,statistics
from mathutils import Vector
from mathutils.bvhtree import BVHTree
args=sys.argv[sys.argv.index('--')+1:];source=pathlib.Path(args[0]);output=pathlib.Path(args[1]);manifest=pathlib.Path(args[2]);data=json.loads(source.read_text())
result={'version':1,'encoding':'base64-u8','prototypes':{}};records={};samples=32
for key,item in data['prototypes'].items():
 p=item['positions'];ns=item['normals'];ix=item['indices'];vertices=[Vector(p[i:i+3]) for i in range(0,len(p),3)];faces=[ix[i:i+3] for i in range(0,len(ix),3)];tree=BVHTree.FromPolygons(vertices,faces,all_triangles=True)
 foliage='tree' in key;radius=.95 if foliage else 2.1;minimum=.57 if foliage else .38;epsilon=.012;cache={};values=[]
 rays=[(math.cos(i*2.3999632297)*math.sqrt((i+.5)/samples),math.sin(i*2.3999632297)*math.sqrt((i+.5)/samples),math.sqrt(1-(i+.5)/samples)) for i in range(samples)]
 for index,point in enumerate(vertices):
  normal=Vector(ns[index*3:index*3+3]);normal.normalize();signature=tuple(round(v,4) for v in (*point,*normal));value=cache.get(signature)
  if value is None:
   up=Vector((0,0,1)) if abs(normal.z)<.95 else Vector((0,1,0));tangent=normal.cross(up).normalized();bitangent=normal.cross(tangent).normalized();origin=point+normal*epsilon;blocked=0
   for a,b,c in rays:
    direction=tangent*a+bitangent*b+normal*c;hit,_,_,distance=tree.ray_cast(origin,direction,radius)
    if hit is not None and distance>epsilon*.5:blocked+=(1-distance/radius)**.65
   visibility=1-blocked/samples;value=round((minimum+(1-minimum)*visibility)*255);cache[signature]=value
  values.append(value)
 entry={'hash':item['hash'],'vertices':item['vertices'],'ao':base64.b64encode(bytes(values)).decode('ascii')};result['prototypes'][key]=entry
 records[key]={'hash':item['hash'],'vertices':item['vertices'],'uniqueSamples':len(cache),'raysPerSample':samples,'radius':radius,'minimumLinear':minimum,'actualMin':min(values)/255,'meanLinear':statistics.mean(values)/255,'actualMax':max(values)/255}
 print(key,item['vertices'],'vertices',len(cache),'unique samples','min/mean/max',min(values),round(statistics.mean(values)),max(values),flush=True)
output.parent.mkdir(parents=True,exist_ok=True);raw=json.dumps(result,separators=(',',':')).encode();output.write_bytes(raw)
record={'schemaVersion':1,'path':'assets/resources/world-v42/environment-ao.json','bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),'generator':'tools/art/world-v42/bake-environment-ao.py','source':'actual WorldV4ModelFactory prototype geometry; 32 cosine hemisphere BVH rays, finite-radius distance-weighted occlusion; applies in runtime vertex colors','lightingScope':'Fixed-sun ReferenceSurface plus these same geometric AO bytes. Not a GPU or device test. No extra offline lighting.','encoding':'one visibility byte per vertex, base64-u8','gamma':'Cocos 3.8.8: decoded vertex display color squared, apply linear AO, encode square root','prototypes':records};manifest.write_text(json.dumps(record,indent=2));print('Wrote production AO',len(raw),'bytes',record['sha256'],flush=True)

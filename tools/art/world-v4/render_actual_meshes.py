import hashlib
"""Offline inspection of actual runtime buffers and ReferenceSurface's exact lighting equation.
This is NOT a Cocos screenshot. There are no additional scene lights, AO passes, or paintovers.
"""
import bpy, json, math, os, sys
from mathutils import Vector
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
source,out=args[:2];limit=args[2:];os.makedirs(out,exist_ok=True)
data=json.load(open(source,encoding='utf8'))
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=8
scene.cycles.use_denoising=False;scene.cycles.max_bounces=2;scene.cycles.transparent_max_bounces=24
scene.render.resolution_x=int(os.environ.get('WORLD_RENDER_WIDTH',data.get('viewport',{}).get('width',750)));scene.render.resolution_y=int(os.environ.get('WORLD_RENDER_HEIGHT',data.get('viewport',{}).get('height',1625)));
if data.get('viewport') and abs(scene.render.resolution_x/scene.render.resolution_y-data['viewport']['width']/data['viewport']['height'])>.0001:raise ValueError('Export the same viewport before rendering; showcase.resize(aspect) is a runtime dependency.')
scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG';scene.render.film_transparent=False
scene.world.use_nodes=True;scene.world.node_tree.nodes['Background'].inputs[0].default_value=(183/255,215/255,219/255,1)
scene.view_settings.view_transform='Raw';scene.view_settings.look='None';scene.view_settings.exposure=0;scene.view_settings.gamma=1
lighting=data.get('lighting',{});atlas=bpy.data.images.load(data['atlas']);atlas.colorspace_settings.name='Non-Color'
grass=bpy.data.images.load(data['grass']) if data.get('grass') else None
if grass:grass.colorspace_settings.name='Non-Color'
materials={};camera_values=[]
def srgb(v):return v*v  # Exact Cocos 3.8.8 gamma.chunk approximation.
def material(surface,transparent):
 rough=surface['x'];spec=surface['y'];terrain=surface.get('z',0)>.5;key=(rough,spec,terrain,transparent)
 if key in materials:return materials[key]
 mat=bpy.data.materials.new('ReferenceSurface_'+str(key));mat.use_nodes=True;n=mat.node_tree.nodes;n.clear();links=mat.node_tree.links
 def node(kind):return n.new(kind)
 def connect(v,socket):
  if hasattr(v,'node'):links.new(v,socket)
  else:socket.default_value=v
 def mathn(op,a,b=0):
  q=node('ShaderNodeMath');q.operation=op;connect(a,q.inputs[0]);connect(b,q.inputs[1]);return q.outputs[0]
 def vec(op,a,b=None):
  q=node('ShaderNodeVectorMath');q.operation=op;connect(a,q.inputs[0]);
  if b is not None:connect(b,q.inputs[1])
  return q.outputs['Value'] if op in ('DOT_PRODUCT','LENGTH','DISTANCE') else q.outputs['Vector']
 def mix(f,a,b):
  q=node('ShaderNodeMixRGB');q.blend_type='MIX';connect(f,q.inputs[0]);connect(a,q.inputs[1]);connect(b,q.inputs[2]);return q.outputs[0]
 color=node('ShaderNodeVertexColor');color.layer_name='RuntimeColor';geo=node('ShaderNodeNewGeometry');uv=node('ShaderNodeUVMap');uv.uv_map='RuntimeUV'
 split=node('ShaderNodeSeparateXYZ');links.new(uv.outputs[0],split.inputs[0]);tex=node('ShaderNodeTexImage');tex.image=grass if terrain else atlas;tex.interpolation='Linear';tex.extension='EXTEND'
 projected=mathn('MULTIPLY',mathn('LESS_THAN',split.outputs[0],-2.5),mathn('GREATER_THAN',split.outputs[0],-3.5))
 ws=node('ShaderNodeSeparateXYZ');links.new(geo.outputs['Position'],ws.inputs[0]);slot=mathn('FLOOR',mathn('ADD',split.outputs[1],.5));water=mathn('LESS_THAN',mathn('ABSOLUTE',mathn('SUBTRACT',slot,6)),.1);density=mathn('ADD',.65,mathn('MULTIPLY',water,-.43))
 plane=node('ShaderNodeCombineXYZ');connect(mathn('DIVIDE',mathn('ADD',mathn('ADD',mathn('MODULO',slot,4),.05),mathn('MULTIPLY',mathn('FRACT',mathn('MULTIPLY',ws.outputs['X'],density)),.90)),4),plane.inputs[0]);connect(mathn('DIVIDE',mathn('ADD',mathn('ADD',mathn('SUBTRACT',3,mathn('FLOOR',mathn('DIVIDE',slot,4))),.05),mathn('MULTIPLY',mathn('FRACT',mathn('MULTIPLY',mathn('MULTIPLY',ws.outputs['Y'],-1),density)),.90)),4),plane.inputs[1]);connect(mix(projected,uv.outputs[0],plane.outputs[0]),tex.inputs[0])
 textured=mathn('MAXIMUM',projected,mathn('MULTIPLY',mathn('GREATER_THAN',split.outputs[0],-.000001),mathn('GREATER_THAN',split.outputs[1],-.000001)))
 base=mix(textured,color.outputs['Color'],vec('MULTIPLY',color.outputs['Color'],vec('MULTIPLY',tex.outputs['Color'],tex.outputs['Color'])))
 if terrain:
  groundUV=node('ShaderNodeCombineXYZ');connect(mathn('FRACT',mathn('MULTIPLY',ws.outputs['X'],.35)),groundUV.inputs[0]);connect(mathn('FRACT',mathn('MULTIPLY',ws.outputs['Y'],-.35)),groundUV.inputs[1]);connect(groundUV.outputs[0],tex.inputs[0]);base=vec('MULTIPLY',vec('ADD',(.86,.86,.86),vec('MULTIPLY',color.outputs['Color'],(.14,.14,.14))),vec('MULTIPLY',tex.outputs['Color'],tex.outputs['Color']))
 if rough>=0:
  N=vec('NORMALIZE',geo.outputs['Normal']);ns=node('ShaderNodeSeparateXYZ');links.new(N,ns.inputs[0])
  L0=lighting.get('sunDirection',[-.48,.78,.40]);L=Vector((L0[0],-L0[2],L0[1])).normalized();L=tuple(L)
  ndl=vec('DOT_PRODUCT',N,L);diffuse=mathn('MAXIMUM',ndl,0);wrap=lighting.get('wrap',.16)
  wrapped=mathn('MINIMUM',1,mathn('MAXIMUM',0,mathn('DIVIDE',mathn('ADD',ndl,wrap),1+wrap)))
  hemi=mix(mathn('MINIMUM',1,mathn('MAXIMUM',0,mathn('ADD',mathn('MULTIPLY',ns.outputs['Z'],.5),.5))),(*lighting.get('ambientGround',[.18,.23,.15]),1),(*lighting.get('ambientTop',[.4,.49,.42]),1))
  sun=lighting.get('sunColor',[1.02,.90,.69]);factor=mathn('MULTIPLY',wrapped,lighting.get('sunStrength',.82));direct=vec('MULTIPLY',sun,vec('ADD',(0,0,0),factor))
  light=vec('ADD',hemi,direct)
  cam=node('ShaderNodeCombineXYZ');cam.name='ReferenceCamera';camera_values.append(cam);V=vec('NORMALIZE',vec('SUBTRACT',cam.outputs[0],geo.outputs['Position']))
  H=vec('NORMALIZE',vec('ADD',L,V));shine=mathn('POWER',mathn('MAXIMUM',vec('DOT_PRODUCT',N,H),0),112-102*max(0,min(1,rough)))
  highlight=vec('MULTIPLY',(1,.93,.78),vec('ADD',(0,0,0),mathn('MULTIPLY',mathn('MULTIPLY',shine,spec*lighting.get('specularScale',.45)),diffuse)))
  shaded=vec('ADD',vec('MULTIPLY',base,light),highlight)
  fog=mathn('MINIMUM',lighting.get('fogStrength',.70),mathn('MAXIMUM',0,mathn('DIVIDE',mathn('SUBTRACT',vec('LENGTH',vec('SUBTRACT',cam.outputs[0],geo.outputs['Position'])),lighting.get('fogStart',55)),lighting.get('fogRange',110))))
  shaded=mix(fog,shaded,(*[srgb(v) for v in lighting.get('fogColor',[.69,.79,.74])],1))
  glowing=mathn('MULTIPLY',mathn('LESS_THAN',split.outputs[0],-1.5),mathn('GREATER_THAN',split.outputs[0],-2.5));result=mix(glowing,shaded,vec('MULTIPLY',base,(1.2,1.2,1.2)))
 elif rough> -1.5:result=vec('MULTIPLY',base,(1.2,1.2,1.2))
 else:result=base
 output_gamma=node('ShaderNodeGamma');connect(result,output_gamma.inputs[0]);output_gamma.inputs[1].default_value=.5
 emission=node('ShaderNodeEmission');connect(output_gamma.outputs[0],emission.inputs[0]);emission.inputs[1].default_value=1
 current=emission.outputs[0]
 if transparent:
  trans=node('ShaderNodeBsdfTransparent');blend=node('ShaderNodeMixShader');connect(color.outputs['Alpha'],blend.inputs[0]);connect(trans.outputs[0],blend.inputs[1]);connect(current,blend.inputs[2]);current=blend.outputs[0]
 # Match the real Cocos default face culling; double-sided details are authored as separate faces.
 back=node('ShaderNodeMixShader');invisible=node('ShaderNodeBsdfTransparent');connect(geo.outputs['Backfacing'],back.inputs[0]);connect(current,back.inputs[1]);connect(invisible.outputs[0],back.inputs[2])
 output=node('ShaderNodeOutputMaterial');connect(back.outputs[0],output.inputs['Surface']);materials[key]=mat;return mat
mesh_data=[];mesh_faces=[];mesh_coplanar=[]
def make_runtime_mesh(index,d,faces,suffix=''):
 p=d['positions'];verts=[(p[i],-p[i+2],p[i+1]) for i in range(0,len(p),3)]
 mesh=bpy.data.meshes.new('RuntimeMesh_'+str(index)+suffix);mesh.from_pydata(verts,[],faces);mesh.materials.append(material(d.get('surface',{'x':.86,'y':.12}),d['transparent']));mesh.update()
 attr=mesh.color_attributes.new(name='RuntimeColor',type='FLOAT_COLOR',domain='POINT');attr.data.foreach_set('color',[v if i%4==3 else srgb(v) for i,v in enumerate(d['colors'])])
 uv=mesh.uv_layers.new(name='RuntimeUV');uvdata=d.get('uvs',[-1,-1]*len(verts));uv.data.foreach_set('uv',[c for loop in mesh.loops for c in uvdata[loop.vertex_index*2:loop.vertex_index*2+2]])
 for polygon in mesh.polygons:polygon.use_smooth=True
 normals=d.get('normals')
 if normals:
  if hasattr(mesh,'use_auto_smooth'):mesh.use_auto_smooth=True
  mesh.normals_split_custom_set_from_vertices([(normals[i],-normals[i+2],normals[i+1]) for i in range(0,len(normals),3)])
 return mesh
for index,d in enumerate(data['meshes']):
 p=d['positions'];verts=[(p[i],-p[i+2],p[i+1]) for i in range(0,len(p),3)];ind=d['indices'];faces=[];seen=set();locations={}
 for i in range(0,len(ind),3):
  face=tuple(ind[i:i+3]);corners=tuple(verts[j] for j in face);key=min(corners,corners[1:]+corners[:1],corners[2:]+corners[:2])
  if len(set(corners))<3 or key in seen:continue
  seen.add(key);locations.setdefault(tuple(sorted(corners)),[]).append(len(faces));faces.append(face)
 # Cycles can skip both exactly coincident opposite faces after a transparent back-face hit.
 # Cocos rasterization culls those back faces before shading. Keep their source buffers and,
 # for this offline camera only, remove the back member of each authored coplanar pair.
 paired={k for group in locations.values() if len(group)>1 for k in group}
 mesh_faces.append(faces);mesh_coplanar.append(paired);mesh_data.append(make_runtime_mesh(index,d,faces))
 if index%80==0:print('Imported actual runtime buffers',index,flush=True)
objects=[]
for n in data['nodes']:
 obj=bpy.data.objects.new(n['name'],mesh_data[n['mesh']] if n['mesh']>=0 else None);scene.collection.objects.link(obj);objects.append(obj)
 if n['parent']>=0:obj.parent=objects[n['parent']]
 p=n['position'];obj.location=(p['x'],-p['z'],p['y']);s=n['scale'];obj.scale=(s['x'],s['z'],s['y'])
 e=n['rotation'];x,y,z=[math.radians(e[a])/2 for a in ['x','y','z']];sx,cx,sy,cy,sz,cz=math.sin(x),math.cos(x),math.sin(y),math.cos(y),math.sin(z),math.cos(z)
 qx=sx*cy*cz+cx*sy*sz;qy=cx*sy*cz+sx*cy*sz;qz=cx*cy*sz-sx*sy*cz;qw=cx*cy*cz-sx*sy*sz
 obj.rotation_mode='QUATERNION';obj.rotation_quaternion=(qw,qx,-qz,qy);obj.hide_render=not n['visible']
cam_data=bpy.data.cameras.new('OfflineInspection_Cocos46deg');cam_obj=bpy.data.objects.new('OfflineInspectionCamera',cam_data);scene.collection.objects.link(cam_obj);scene.camera=cam_obj
cam_data.type='PERSP';cam_data.sensor_fit='VERTICAL';cam_data.angle_y=math.radians(46);cam_data.clip_start=.1;cam_data.clip_end=240
coplanar_cache={}
for camera in data['cameras']:
 if limit and camera['name'] not in limit:continue
 cam_data.angle_y=math.radians(camera.get('fov',46))
 p=camera['position'];t=camera['target'];cam_obj.location=(p['x'],-p['z'],p['y']);target=Vector((t['x'],-t['z'],t['y']));cam_obj.rotation_euler=(target-cam_obj.location).to_track_quat('-Z','Y').to_euler()
 bpy.context.view_layer.update()
 for obj,record in zip(objects,data['nodes']):
  index=record['mesh']
  if index<0 or not record['visible'] or not mesh_coplanar[index]:continue
  local_camera=obj.matrix_world.inverted()@cam_obj.location;positions=data['meshes'][index]['positions'];removed=[]
  for k in mesh_coplanar[index]:
   points=[Vector((positions[j*3],-positions[j*3+2],positions[j*3+1])) for j in mesh_faces[index][k]]
   if (points[1]-points[0]).cross(points[2]-points[0]).dot(local_camera-points[0])<=0:removed.append(k)
  cache_key=(index,tuple(sorted(removed)))
  if cache_key not in coplanar_cache:
   removed_set=set(removed);coplanar_cache[cache_key]=make_runtime_mesh(index,data['meshes'][index],[face for k,face in enumerate(mesh_faces[index]) if k not in removed_set],'_camera_cull')
  obj.data=coplanar_cache[cache_key]
 for n in camera_values:
  for i,value in enumerate(cam_obj.location):n.inputs[i].default_value=value
 scene.render.filepath=os.path.join(out,camera['name']+'.png');print('Rendering OFFLINE ACTUAL MESH + RUNTIME SHADER EQUATION',camera['name'],flush=True);bpy.ops.render.render(write_still=True)
 receipt={'scope':'offline actual mesh with runtime shader approximation; not Cocos GPU screenshot','sourceJsonSha256':hashlib.sha256(open(source,'rb').read()).hexdigest(),'pngSha256':hashlib.sha256(open(scene.render.filepath,'rb').read()).hexdigest(),'viewport':data.get('viewport'),'renderSize':{'width':scene.render.resolution_x,'height':scene.render.resolution_y},'cameraName':camera['name'],'sourceIdentity':data.get('sourceIdentity',{}),'gamma':'Cocos 3.8.8 c*c, sqrt(c), Blender Raw output','rendererSha256':hashlib.sha256(open(__file__,'rb').read()).hexdigest(),'coplanarFaces':'Only camera-facing member kept for coincident opposite-winding pair, matching raster back-face culling'}
 with open(os.path.join(out,camera['name']+'.receipt.json'),'w') as receipt_file:json.dump(receipt,receipt_file,indent=2)
print('Offline scene inspection complete. Actual Cocos GPU/phone rendering is not certified by these images.',flush=True)

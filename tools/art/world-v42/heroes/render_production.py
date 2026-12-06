import bpy, os, sys, json
ROOT=os.path.dirname(os.path.abspath(__file__))
# Import without running the builder; all meshes below are the saved production source.
import importlib.util
spec=importlib.util.spec_from_file_location('hero_builder',os.path.join(ROOT,'build_heroes.py'));builder=importlib.util.module_from_spec(spec);spec.loader.exec_module(builder)
bpy.ops.wm.open_mainfile(filepath=os.path.join(ROOT,'output','reference-heroes-production.blend'))
for o in list(bpy.data.objects):
 parts=o.name.split('__')
 if len(parts)>=3:
  builder.ALL_HERO.setdefault(parts[0],{'objects':[]})['objects'].append(o)
  builder.MESH_INFO[o.name]={'bone':parts[1]}
# First render one three-quarter view per model; every mesh is the exported source.
camera=builder.setup_preview();scene=bpy.context.scene
scene.render.resolution_x=768 if '--quality' in sys.argv else 512;scene.render.resolution_y=scene.render.resolution_x;scene.cycles.samples=96 if '--quality' in sys.argv else 12
for hero in ['rabbit','monkey','penguin','ranger','bus']:
 if '--hero' in sys.argv and hero != sys.argv[sys.argv.index('--hero')+1]:continue
 entry=builder.ALL_HERO[hero]
 for other,e in builder.ALL_HERO.items():
  for o in e['objects']:o.hide_render=other!=hero
 if hero=='bus':
  for o in entry['objects']:
   if builder.MESH_INFO[o.name]['bone'] in ['rack','cooler','tools','winchGuard','tyres','careKit','ramp']:o.hide_render=True
 camera.data.ortho_scale=7.5 if hero=='bus' else 2.85
 views=[('threequarter',(6,-9,5.0 if hero=='bus' else 3.4))]
 if '--views' in sys.argv:views += [('front',(0,-9,3.2 if hero=='bus' else 2.0)),('rear',(-6,9,5.0 if hero=='bus' else 3.0))]
 for view,loc in views:
  camera.location=loc
  builder.point_camera(camera,(0,0,1.45 if hero=='bus' else 1.12))
  scene.render.filepath=os.path.join(ROOT,'output',hero+'-'+view+'.png');bpy.ops.render.render(write_still=True)
  print('MODEL_RENDERED',hero,view,flush=True)

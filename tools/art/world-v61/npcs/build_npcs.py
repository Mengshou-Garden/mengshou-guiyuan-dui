"""Six original V6.1 NPC meshes, real depth and independently articulated rigid joints.
Reuses only this project's original mesh exporter. No billboard or portrait texture.
The five existing animal/ranger/bus definitions are preserved byte-for-byte as JSON values.
Run: blender --background --python tools/art/world-v61/npcs/build_npcs.py
"""
import bpy, math, os, json, hashlib, importlib.util
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'../../../..'))
OUT=os.path.join(os.path.dirname(__file__),'output');os.makedirs(OUT,exist_ok=True)
spec=importlib.util.spec_from_file_location('original_hero_exporter',os.path.join(ROOT,'tools/art/world-v42/heroes/build_heroes.py'))
H=importlib.util.module_from_spec(spec);spec.loader.exec_module(H)
H.OUT=OUT;H.RESOURCE=os.path.join(OUT,'npc-only.json')
RUNTIME=os.path.join(ROOT,'assets/resources/world-v42/heroes.json')
BASE=json.load(open(RUNTIME));OLD={k:hashlib.sha256(json.dumps(v,sort_keys=True).encode()).hexdigest() for k,v in BASE['heroes'].items() if not k.startswith('npc-')}
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)

def ell(name,p,s,bone='body',family='cloth',color='#f0dfbb',seg=16,rings=10):
 return H.ellipsoid(name,p,s,bone,family,color,-1,seg,rings)
def box(name,p,s,color,bone='body',family='cloth',r=.04):return H.rounded(name,p,s,r,bone,family,color,-1,2)
def tube(name,pts,r,color,bone='body',family='cloth',sides=8):return H.tube(name,pts,r,bone,family,color,-1,sides)
def ring(name,p,axis,r,t,color,bone='body',family='metal'):return H.ring(name,p,axis,r,t,bone,family,color,-1,20,6)

SKIN='#edbd92';HAIR='#68452e';CREAM='#f4e7c9';GREEN='#557346';BROWN='#725038'
IDENTITIES={
 'zhou':('周伯','old keeper','#f2e4c6','#6c784d','#776951',.38),
 'lin':('林医生','female veterinarian','#f3efde','#5d8365','#65745b',.31),
 'liang':('梁叔','carpenter','#ede2ca','#405569','#655d4b',.43),
 'tang':('唐掌柜','pharmacist','#e8d4ac','#834f4b','#65564c',.44),
 'lan':('小岚','female ranger','#657c46','#657c46','#68764a',.31),
 'he':('阿禾','female farmer','#eee3c7','#cea54b','#98784b',.33),
}
def build(person):
 name,role,shirt,apron,pants,width=IDENTITIES[person]
 bones={'body':(None,(0,0,0)),'head':('body',(0,1.62,0)),'armL':('body',(-width,1.34,0)),'forearmL':('armL',(-width-.09,1.06,.02)),'armR':('body',(width,1.34,0)),'forearmR':('armR',(width+.09,1.06,.02)),'legL':('body',(-.19,.71,0)),'shinL':('legL',(-.19,.4,.02)),'legR':('body',(.19,.71,0)),'shinR':('legR',(.19,.4,.02)),'tool':('forearmR',(width+.13,.88,.11))}
 H.begin('npc-'+person,bones)
 ell('Tailored full torso',(0,1.13,0),(width,.43,.24),color=shirt)
 box('Waist and trouser hip',(0,.78,0),(width*1.75,.27,.44),pants,r=.08)
 for side in [-1,1]:
  leg='legL' if side<0 else 'legR';shin='shinL' if side<0 else 'shinR';arm='armL' if side<0 else 'armR';fore='forearmL' if side<0 else 'forearmR'
  tube('Trouser thigh',[(side*.19,.78,0),(side*.19,.39,.02)],.135,pants,leg)
  tube('Trouser shin',[(side*.19,.44,.02),(side*.19,.16,.05)],.12,pants,shin)
  box('Boot',(side*.19,.115,.11),(.29,.22,.43),BROWN,shin,'rubber',.08)
  box('Boot sole',(side*.19,.028,.13),(.30,.05,.45),'#453a2a',shin,'rubber',.02)
  tube('Upper sleeve',[(side*(width-.04),1.4,0),(side*(width+.09),1.04,.02)],[.13,.105],shirt,arm)
  ring('Rolled cuff',(side*(width+.09),1.055,.02),(0,1,0),.105,.022,CREAM,arm,'cloth')
  tube('Forearm',[(side*(width+.09),1.07,.02),(side*(width+.13),.83,.09)],[.074,.065],SKIN,fore,'skin')
  ell('Hand',(side*(width+.13),.79,.11),(.087,.11,.08),fore,'skin',SKIN)
  ell('Thumb',(side*(width+.07),.81,.16),(.033,.055,.035),fore,'skin',SKIN,12,8)
 ell('Neck',(0,1.52,0),(.12,.15,.12),'head','skin',SKIN)
 headwidth=.39 if person=='tang' else .35 if person in ['zhou','liang'] else .31
 ell('Face',(0,1.79,.015),(headwidth,.35,.285),'head','skin',SKIN,24,14)
 for side in [-1,1]:
  ell('Ear',(side*headwidth,1.77,.01),(.07,.102,.055),'head','skin',SKIN,14,8)
  ell('Eye white',(side*.12,1.82,.269),(.047,.062,.026),'head','skin','#fff5dc',16,10)
  ell('Warm brown eye',(side*.12,1.82,.291),(.029,.043,.014),'head','skin','#453124',14,8)
  ell('Eye glint',(side*.116,1.835,.304),(.010,.012,.006),'head','enamel','#fff9df',10,6)
  tube('Eyebrow',[(side*.075,1.914,.259),(side*.13,1.931,.257),(side*.18,1.91,.247)],.018,'#e7dfc9' if person=='zhou' else HAIR,'head','fur')
 ell('Nose',(0,1.75,.294),(.061,.073,.058),'head','skin','#e3aa7f',14,8)
 tube('Kind smile',[(-.088,1.665,.263),(-.045,1.644,.281),(0,1.64,.287),(.045,1.644,.281),(.088,1.665,.263)],.011,'#965e43','head','skin')
 # Cap occupies the top/back hemisphere; the face is not covered by a sphere.
 color='#dbd6c6' if person=='zhou' else HAIR
 verts=[];faces=[];cols=24;rows=10
 for j in range(rows+1):
  for i in range(cols+1):
   a=(i/cols-.5)*math.pi*2;theta=j/rows*(1.04 if math.cos(a)>.3 else 1.8)
   verts.append(((headwidth+.015)*math.sin(theta)*math.sin(a),1.8+.36*math.cos(theta),.015+.295*math.sin(theta)*math.cos(a)))
 for j in range(rows):
  for i in range(cols):
   a=j*(cols+1)+i;faces.append((a,a+cols+1,a+cols+2,a+1))
 H.mesh('Sculpted scalp cap',verts,faces,'head','fur',color)
 for x in [-.21,-.09,.04,.16]:
  tube('Swept hair lock',[(x*.6,2.10,.12),(x-.04,2.03,.23),(x,1.96,.255)],[.065,.055,.008],color,'head','fur')
 if person in ['zhou','liang','tang']:
  for side in [-1,1]:tube('Curved moustache',[(side*.02,1.705,.323),(side*.07,1.71,.31),(side*.14,1.68,.273)],[.028,.033,.008],color,'head','fur')
 if person=='zhou':
  for side in [-1,1]:box('Olive vest panel',(side*.20,1.17,.22),(.28,.57,.06),apron,r=.025)
  tube('Vest seam',[(0,1.44,.25),(0,.88,.27)],.012,'#9a9b6a')
  ring('Key ring',(.29,.9,.285),(0,0,1),.075,.012,'#c6a55f')
  for i in range(3):box('Old key',(.26+i*.025,.78,.291),(.018,.14,.02),'#b79a5b',family='metal',r=.005)
 elif person=='lin':
  for side in [-1,1]:box('White coat skirt',(side*.18,.92,.25),(.30,.51,.065),'#f7f3e5',r=.03)
  box('Green blouse',(0,1.24,.245),(.22,.40,.07),apron,r=.03)
  for side in [-1,1]:tube('Coat lapel',[(side*.05,1.49,.19),(side*.18,1.3,.285),(side*.09,1.15,.29)],.04,'#fff8e9')
  ell('Tied brown bun',(0,1.96,-.31),(.18,.17,.18),'head','fur',HAIR)
  box('Green hair ribbon',(0,1.99,-.45),(.3,.09,.04),'#648557','head',r=.025)
  tube('Satchel strap',[(-.28,1.49,.18),(0,1.2,.29),(.34,.86,.22)],.035,'#946e48')
  box('Medical satchel',(.39,.81,.08),(.30,.36,.25),'#b38d5f',r=.065)
  box('Satchel green badge',(.39,.84,.22),(.15,.12,.025),'#668d6e',r=.025)
 elif person=='liang':
  box('Navy apron',(0,1.04,.26),(.65,.68,.075),apron,r=.055)
  for side in [-1,1]:tube('Apron strap',[(side*.20,.98,.3),(side*.22,1.48,.10)],.034,apron)
  box('Apron tool pocket',(.16,.96,.313),(.28,.22,.033),'#516c7b',r=.025)
  box('Wooden folding rule',(.21,1.08,.34),(.05,.36,.04),'#dbbc73',r=.008)
  tube('Hammer handle',[(width+.13,.84,.10),(width+.13,.56,.12)],.035,'#ab7c45','tool')
  box('Hammer head',(width+.13,.55,.12),(.25,.09,.09),'#647170','tool','metal',.02)
  for x in [-.18,0,.18]:ell('Wavy hair crest',(x,2.10,.03),(.13,.10,.13),'head','fur',HAIR)
 elif person=='tang':
  box('Maroon apron',(0,1.02,.29),(.70,.70,.07),apron,r=.06)
  box('Ledger pocket',(0,.98,.34),(.34,.22,.025),'#a16658',r=.02)
  for side in [-1,1]:
   ring('Round spectacles',(side*.135,1.82,.313),(0,0,1),.092,.012,'#755d38','head')
  tube('Spectacles bridge',[(-.042,1.83,.319),(.042,1.83,.319)],.010,'#755d38','head','metal')
  ell('Hair bun',(0,2.17,-.05),(.13,.12,.13),'head','fur',HAIR)
  ell('Small goatee',(0,1.54,.24),(.065,.075,.035),'head','fur',HAIR)
 elif person=='lan':
  box('Ranger jacket placket',(0,1.12,.252),(.055,.55,.025),'#a4ad72',r=.01)
  for side in [-1,1]:box('Jacket pocket',(side*.16,1.18,.25),(.20,.15,.025),'#778951',r=.02)
  tube('Yellow neckerchief',[(-.2,1.46,.12),(0,1.37,.27),(.2,1.46,.12)],.065,'#d7bb56')
  ell('Neckerchief knot',(0,1.34,.285),(.063,.075,.035),color='#dbb34a')
  tube('Crossbody belt',[(-.29,1.45,.17),(0,1.16,.29),(.31,.87,.20)],.033,'#90633d')
  tube('High ponytail',[(0,2.10,-.21),(0,2.15,-.36),(.08,1.98,-.44),(.14,1.76,-.40)],[.12,.15,.12,.045],HAIR,'head','fur',12)
  ring('Ponytail tie',(0,2.1,-.28),(0,0,1),.105,.02,'#b4a354','head','cloth')
  ell('Paw shoulder patch',(-.36,1.35,.105),(.06,.08,.02),'armL','cloth','#ddcb87',12,8)
 elif person=='he':
  box('Golden overall bib',(0,1.07,.245),(.52,.54,.07),apron,r=.05)
  for side in [-1,1]:
   tube('Overall strap',[(side*.19,1.12,.28),(side*.22,1.48,.08),(side*.23,1.2,-.23)],.035,apron)
   for i in range(4):ell('Curled braid',(side*(.29+.02*(i%2)),1.8-i*.12,-.04),(.085,.095,.08),'head','fur',HAIR,12,8)
  ell('Straw hat crown',(0,2.12,0),(.38,.17,.33),'head','cloth','#c5ab68',24,10)
  ell('Full hat brim',(0,2.04,0),(.55,.043,.49),'head','cloth','#dfc785',28,8)
  ring('Hat band',(0,2.09,0),(0,1,0),.34,.026,'#8c7b46','head','cloth')
  ell('Leaf badge',(.13,1.22,.295),(.07,.11,.018),color='#5e8b4d',seg=12,rings=8)
  box('Seed pouch',(.34,.84,.10),(.22,.26,.19),'#b49662',r=.05)
 print('NPC_BUILT',person,len(H.ALL_HERO[H.HERO]['objects']),flush=True)

for person in IDENTITIES:build(person)
library=H.export_library()
BASE['heroes'].update(library['heroes'])
for k,expected in OLD.items():assert hashlib.sha256(json.dumps(BASE['heroes'][k],sort_keys=True).encode()).hexdigest()==expected
with open(RUNTIME,'w')as f:json.dump(BASE,f,separators=(',',':'))
manifest=json.load(open(os.path.join(OUT,'manifest.json')))
manifest.update({'productionFile':'assets/resources/world-v42/heroes.json','libraryBytes':os.path.getsize(RUNTIME),'sha256':hashlib.sha256(open(RUNTIME,'rb').read()).hexdigest(),'unchangedPriorHeroes':OLD,'identities':{k:{'name':v[0],'role':v[1]} for k,v in IDENTITIES.items()},'referenceImages':['V6.1-screen-26-six-NPC-identities'],'animation':'Rigid articulated joints: head, upper arms, forearms, thighs, shins and tools. Not skin-weighted.'})
with open(os.path.join(OUT,'manifest.json'),'w')as f:json.dump(manifest,f,ensure_ascii=False,indent=2)
H.install_authoring_rigs();H.export_glbs()
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT,'v61-six-npc-production.blend'))
# Actual 3D contact sheets from front and rear are production QA, not game screenshots.
camera=H.setup_preview();scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=8
scene.render.resolution_x=720;scene.render.resolution_y=960;scene.render.resolution_percentage=100
camera.data.ortho_scale=3.0
for person in IDENTITIES:
 for key,entry in H.ALL_HERO.items():
  for obj in entry['objects']:obj.hide_render=key!='npc-'+person
 for view,pos in [('front',(3,-8,3)),('rear',(-3,8,3))]:
  camera.location=pos;H.point_camera(camera,(0,0,1.15));scene.render.filepath=os.path.join(OUT,person+'-'+view+'.png');bpy.ops.render.render(write_still=True)
print('NPC_RUNTIME_BYTES',os.path.getsize(RUNTIME),flush=True)

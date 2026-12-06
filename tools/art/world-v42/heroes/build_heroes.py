"""Original V4.2 sculpted production heroes. Blender 4.3; source-reference proportions.
Creates real smooth meshes + independent rig parts, a packed Cocos library and GLB.
No billboards, painted character sprites or third-party models are used.
"""
import bpy, math, json, os, sys, base64, struct, colorsys, hashlib
from mathutils import Vector
from collections import defaultdict
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'../../../..'))
OUT=os.path.join(os.path.dirname(__file__),'output');os.makedirs(OUT,exist_ok=True)
RESOURCE=os.path.join(ROOT,'assets/resources/world-v42/heroes.json')
TAU=math.pi*2
HERO=None; BONES={}; MESH_INFO={}; MATERIALS={}; ALL_HERO={}

def C(p): return (p[0],-p[2],p[1])
def CC(p): return (p[0],p[2],-p[1])
def rgb(h):
 h=h.lstrip('#');return tuple(int(h[i:i+2],16)/255 for i in (0,2,4))
def linear(c): return c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4

def material(family,color,alpha=1):
 key=(family,color,alpha)
 if key in MATERIALS:return MATERIALS[key]
 m=bpy.data.materials.new(family+'_'+color);m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF');r=rgb(color)
 p.inputs['Base Color'].default_value=(*(linear(v) for v in r),1)
 p.inputs['Roughness'].default_value={'fur':.83,'skin':.61,'cloth':.83,'enamel':.29,'glass':.12,'rubber':.84,'metal':.28,'light':.25}.get(family,.6)
 if family=='metal':p.inputs['Metallic'].default_value=.7
 if family=='glass':
  p.inputs['Alpha'].default_value=alpha;p.inputs['Transmission Weight'].default_value=.18;p.inputs['IOR'].default_value=1.45
 if family=='light':p.inputs['Emission Color'].default_value=(*(linear(v) for v in r),1);p.inputs['Emission Strength'].default_value=.18
 if family=='fur':p.inputs['Sheen Weight'].default_value=.28;p.inputs['Sheen Roughness'].default_value=.75
 if family=='skin':p.inputs['Subsurface Weight'].default_value=.045
 MATERIALS[key]=m;return m

def begin(name,bones):
 global HERO,BONES
 HERO=name;BONES={k:{'parent':v[0],'position':v[1]} for k,v in bones.items()};ALL_HERO[name]={'bones':BONES,'objects':[]}

def tag(o,bone,family,color,slot=-1,alpha=1):
 o.name=f'{HERO}__{bone}__{o.name}';o.data.materials.append(material(family,color,alpha))
 for p in o.data.polygons:p.use_smooth=True
 MESH_INFO[o.name]={'hero':HERO,'bone':bone,'family':family,'color':rgb(color),'slot':slot,'alpha':alpha}
 ALL_HERO[HERO]['objects'].append(o);return o

def mesh(name,verts,faces,bone='body',family='fur',color='#eeddb8',slot=-1,uvs=None,alpha=1):
 me=bpy.data.meshes.new(name);me.from_pydata([C(v) for v in verts],[],faces);me.update()
 if uvs:
  uv=me.uv_layers.new(name='UVMap')
  for p in me.polygons:
   for li in p.loop_indices:uv.data[li].uv=uvs[me.loops[li].vertex_index]
 o=bpy.data.objects.new(name,me);bpy.context.collection.objects.link(o);return tag(o,bone,family,color,slot,alpha)

def ellipsoid(name,center,scale,bone='body',family='fur',color='#eeddb8',slot=-1,seg=28,rings=18,shape=None):
 vs=[];fs=[];uv=[]
 for j in range(rings+1):
  t=j/rings;theta=t*math.pi
  for i in range(seg+1):
   phi=(i/seg-.5)*TAU;nx=math.sin(theta)*math.sin(phi);ny=math.cos(theta);nz=math.sin(theta)*math.cos(phi)
   x,y,z=nx*scale[0],ny*scale[1],nz*scale[2]
   if shape:x,y,z=shape(x,y,z,nx,ny,nz)
   vs.append((center[0]+x,center[1]+y,center[2]+z));uv.append((i/seg,1-t))
 for j in range(rings):
  for i in range(seg):
   a=j*(seg+1)+i;b=a+seg+1;fs.append((a,b,b+1,a+1))
 return mesh(name,vs,fs,bone,family,color,slot,uv)

def rounded(name,center,size,radius,bone='body',family='enamel',color='#e9d7ac',slot=-1,segments=4):
 bpy.ops.mesh.primitive_cube_add(size=1,location=C(center));o=bpy.context.object;o.name=name;o.dimensions=(size[0],size[2],size[1]);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
 if radius>0:
  mod=o.modifiers.new('Continuous rounded corners','BEVEL');mod.width=min(radius,min(size)*.48);mod.segments=segments
  bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_apply(modifier=mod.name)
 # Angle-weighted normals preserve broad panels while smoothing manufactured roundovers.
 n=o.modifiers.new('Weighted smooth surfaces','WEIGHTED_NORMAL');n.keep_sharp=True;n.weight=40
 try:bpy.ops.object.modifier_apply(modifier=n.name)
 except:pass
 return tag(o,bone,family,color,slot)

def tube(name,points,radii,bone='body',family='fur',color='#a96b3c',slot=-1,sides=10):
 pts=[Vector(p) for p in points];vs=[];uv=[];fs=[];previous_u=None
 if isinstance(radii,(float,int)):radii=[radii]*len(pts)
 for j,p in enumerate(pts):
  axis=(pts[min(len(pts)-1,j+1)]-pts[max(0,j-1)]).normalized()
  # Project the preceding frame into the new tangent plane. Selecting a new
  # world reference axis independently per ring causes visible twists/cracks
  # on curled tails and swept hair as the tangent crosses the axis threshold.
  u=previous_u-axis*previous_u.dot(axis) if previous_u is not None else Vector((0,0,0))
  if u.length<.001:
   ref=Vector((0,1,0)) if abs(axis.y)<.9 else Vector((1,0,0));u=axis.cross(ref)
  u.normalize();v=axis.cross(u).normalized();previous_u=u.copy()
  for i in range(sides):
   a=i/sides*TAU;q=p+(u*math.cos(a)+v*math.sin(a))*radii[j];vs.append(tuple(q));uv.append((i/sides,j/max(1,len(pts)-1)))
 for j in range(len(pts)-1):
  for i in range(sides):a=j*sides+i;b=j*sides+(i+1)%sides;fs.append((a,b,b+sides,a+sides))
 fs.append(tuple(reversed(range(sides))));fs.append(tuple((len(pts)-1)*sides+i for i in range(sides)))
 return mesh(name,vs,fs,bone,family,color,slot,uv)

def bezier(p0,p1,p2,p3,n=18):
 return [tuple((1-t)**3*a+3*(1-t)**2*t*b+3*(1-t)*t*t*c+t**3*d for a,b,c,d in zip(p0,p1,p2,p3)) for t in [i/n for i in range(n+1)]]

def ring(name,center,axis,radius,tube_radius,bone='body',family='metal',color='#d7b66b',slot=-1,seg=32,sides=8):
 a=Vector(axis).normalized();u=a.cross(Vector((0,1,0)) if abs(a.y)<.9 else Vector((1,0,0))).normalized();v=a.cross(u)
 points=[tuple(Vector(center)+radius*(u*math.cos(i/seg*TAU)+v*math.sin(i/seg*TAU))) for i in range(seg+1)]
 return tube(name,points,tube_radius,bone,family,color,slot,sides)

def capsule(name,points,radius,bone,family,color,slot=-1,seg=14):
 # A continuous tapered arm/leg rather than visibly intersecting spheres.
 profile=[0,.52,.86,1,1,.92,.66,0]
 pp=[];rr=[]
 for i in range(8):
  t=i/7;p=tuple(points[0][k]*(1-t)+points[-1][k]*t for k in range(3));pp.append(p);rr.append(max(.002,radius*profile[i]))
 return tube(name,pp,rr,bone,family,color,slot,seg)

# A round plush head has a continuous cheek-and-muzzle displacement, not detached face balls.
def head_surface(center,scale,cheek=.05,muzzle=.04):
 def z(x,y):
  xx=(x-center[0])/scale[0];yy=(y-center[1])/scale[1]
  zz=scale[2]*math.sqrt(max(.004,1-xx*xx-yy*yy))
  zz+=cheek*math.exp(-((abs(xx)-.48)/.32)**2-((yy+.25)/.42)**2)
  zz+=muzzle*math.exp(-(xx/.48)**2-((yy+.32)/.28)**2)
  return center[2]+zz
 return z

def pear_surface(center,scale,kx=0,kz=0):
 def z(x,y):
  ny=(y-center[1])/scale[1];rx=scale[0]*(1-kx*ny);rz=scale[2]*(1-kz*ny)
  return center[2]+rz*math.sqrt(max(.004,1-((x-center[0])/rx)**2-ny*ny))
 return z

def sculpt_head(name,center,scale,bone,fur,slot,cheek=.05,muzzle=.04):
 surface=head_surface(center,scale,cheek,muzzle)
 def shape(x,y,z,nx,ny,nz):
  if nz>0:z+=(surface(center[0]+x,center[1]+y)-(center[2]+z))*nz**.25
  # Broad lower cheeks and a subtly narrowed temple.
  x*=1+.035*math.exp(-((ny+.25)/.3)**2)
  return x,y,z
 ellipsoid(name,center,scale,bone,'fur',fur,slot,36,24,shape)
 return surface

def face_patch(name,outline,zfunc,bone='head',color='#efc38b',family='skin',alpha=1):
 # Analytic conforming surface, sampled densely enough to remain above a convex
 # skull/torso. A flat fan would cut through the sculpture between its endpoints.
 if len(outline)<14:
  original=outline;outline=[]
  for i,p1 in enumerate(original):
   p0=original[i-1];p2=original[(i+1)%len(original)];p3=original[(i+2)%len(original)]
   for j in range(4):
    t=j/4;outline.append(tuple(.5*((2*p1[k])+(-p0[k]+p2[k])*t+(2*p0[k]-5*p1[k]+4*p2[k]-p3[k])*t*t+(-p0[k]+3*p1[k]-3*p2[k]+p3[k])*t*t*t)for k in range(2)))
 if sum(outline[i][0]*outline[(i+1)%len(outline)][1]-outline[(i+1)%len(outline)][0]*outline[i][1] for i in range(len(outline)))<0:outline=list(reversed(outline))
 cx=sum(p[0] for p in outline)/len(outline);cy=sum(p[1] for p in outline)/len(outline);vs=[(cx,cy,zfunc(cx,cy)+.009)];fs=[]
 count=len(outline);span=max(max(p[k]for p in outline)-min(p[k]for p in outline)for k in range(2));rings=14 if span>.5 else 4
 for ring in range(1,rings+1):
  f=ring/rings
  for x,y in outline:
   xx=cx+(x-cx)*f;yy=cy+(y-cy)*f;vs.append((xx,yy,zfunc(xx,yy)+.009))
 for i in range(count):fs.append((0,1+i,1+(i+1)%count))
 for ring in range(rings-1):
  for i in range(count):
   a=1+ring*count+i;b=1+ring*count+(i+1)%count;c=a+count;d=b+count;fs.append((a,c,d,b))
 return mesh(name,vs,fs,bone,family,color,-1,alpha=alpha)

def ellipse_patch(name,x,y,rx,ry,zfunc,bone='head',color='#f0b092',family='skin',n=28):
 return face_patch(name,[(x+rx*math.cos(i/n*TAU),y+ry*math.sin(i/n*TAU)) for i in range(n)],zfunc,bone,color,family)

def eyes_and_smile(cx,cy,scale,zfunc,bone='head',species='rabbit'):
 for side in [-1,1]:
  x=cx+side*.195*scale;y=cy+.085*scale
  # Eyes are glossy, almost flush black ovals with tiny white specular highlights, no protruding white eyeballs.
  ellipsoid('Inset glossy eye',(x,y,zfunc(x,y)+.012),(.067*scale,.105*scale,.018*scale),bone,'enamel','#201d18',-1,20,12)
  ellipsoid('Eye warm reflection',(x+side*.012*scale,y-.027*scale,zfunc(x,y)+.031),(.018*scale,.028*scale,.003),bone,'enamel','#66412a',-1,12,8)
  ellipsoid('Eye white catchlight',(x-.022*scale,y+.043*scale,zfunc(x,y)+.032),(.019*scale,.027*scale,.005),bone,'light','#fffaf0',-1,12,8)
  ellipsoid('Eye tiny glint',(x+.023*scale,y-.037*scale,zfunc(x,y)+.032),(.008*scale,.011*scale,.003),bone,'light','#fffaf0',-1,10,6)
  yy=cy+.265*scale;points=[(x+t*.086*scale,yy+(.03*(1-t*t))*scale,zfunc(x+t*.086*scale,yy+(.03*(1-t*t))*scale)+.014) for t in [-1,-.6,-.2,.2,.6,1]]
  tube('Soft expressive eyebrow',points,[.006,.012,.015,.015,.012,.004],bone,'fur','#71472b',-1,8)
  ellipse_patch('Soft peach cheek',cx+side*.325*scale,cy-.105*scale,.08*scale,.045*scale,zfunc,bone,'#edb094' if species!='monkey' else '#e8a675')
 # Pleasant open smile carved as a conforming dark opening, cream teeth and pink tongue inside.
 mouth=[(-.145,-.165),(-.09,-.18),(0,-.18),(.09,-.16),(.145,-.135),(.115,-.235),(.07,-.31),(0,-.335),(-.07,-.31),(-.12,-.245)]
 outline=[(cx+x*scale,cy+y*scale) for x,y in mouth]
 face_patch('Open happy mouth',outline,lambda x,y:zfunc(x,y)+.018,bone,'#5c2416','skin')
 tongue=[(-.075,-.29),(-.045,-.265),(0,-.255),(.055,-.265),(.075,-.29),(.045,-.314),(0,-.324),(-.045,-.314)]
 face_patch('Tongue inside smile',[(cx+x*scale,cy+y*scale)for x,y in tongue],lambda x,y:zfunc(x,y)+.028,bone,'#e66e55','skin')
 teeth=[(-.084,-.177),(.06,-.164),(.055,-.207),(-.077,-.214)]
 face_patch('Two warm smile teeth',[(cx+x*scale,cy+y*scale)for x,y in teeth],lambda x,y:zfunc(x,y)+.03,bone,'#fff2d8','skin')
 noseY=cy-.1*scale;ellipsoid('Small sculpted nose',(cx,noseY,zfunc(cx,noseY)+.025),(.061*scale,.042*scale,.042*scale),bone,'skin','#bd7351' if species=='monkey' else '#d88d73',-1,20,12)

def toe_lines(center,bone,color='#cbaa7a',s=1):
 for dx in [-.055,.045]:
  p=bezier((center[0]+dx*s,center[1]+.09*s,center[2]+.16*s),(center[0]+dx*s,center[1]+.1*s,center[2]+.21*s),(center[0]+dx*s,center[1]+.055*s,center[2]+.27*s),(center[0]+dx*s,center[1]+.02*s,center[2]+.28*s),8)
  tube('Fine paw crease',p,.006*s,bone,'skin',color,-1,6)

def make_rabbit():
 begin('rabbit',{'body':(None,(0,0,0)),'head':('body',(0,1.18,.05)),'legL':('body',(-.24,.24,.08)),'legR':('body',(.24,.24,.08)),'armL':('body',(-.38,.88,.02)),'armR':('body',(.38,.88,.02)),'earL':('head',(-.20,1.52,.02)),'earR':('head',(.20,1.52,.02)),'tail':('body',(0,.52,-.35))})
 fur='#f2dfb9'
 ellipsoid('Continuous pear shaped plush torso',(0,.64,0),(.42,.56,.34),'body','fur',fur,12,28,20,lambda x,y,z,nx,ny,nz:(x*(1-.2*ny),y,z*(1-.1*ny)))
 belly=pear_surface((0,.64,0),(.42,.56,.34),.2,.1);ellipse_patch('Cream belly plush panel',0,.64,.28,.34,belly,'body','#fff0d0','fur')
 face=sculpt_head('Rounded cheek skull',(0,1.22,.055),(.49,.43,.38),'head',fur,12,.045,.055)
 eyes_and_smile(0,1.255,.91,face,'head','rabbit')
 for side in [-1,1]:
  bone='earL' if side<0 else 'earR';base=(side*.2,1.52,.02);pts=[]
  # Tapered teardrop ear volume with an independently deformable root, turned outward.
  vs=[];fs=[];uv=[];rows=18;cols=18
  for j in range(rows+1):
   t=j/rows;w=.128*(math.sin(math.pi*t)**.55)+.025*(1-t);depth=.055*(math.sin(math.pi*t)**.65)+.018
   for i in range(cols+1):
    a=i/cols*TAU;vs.append((base[0]+side*.22*t+math.sin(a)*w,base[1]+.78*t,base[2]+.025*t+math.cos(a)*depth));uv.append((i/cols,t))
  for j in range(rows):
   for i in range(cols):a=j*(cols+1)+i;b=a+cols+1;fs.append((a,a+1,b+1,b))
  mesh('Soft sculpted long ear',vs,fs,bone,'fur',fur,12,uv)
  inner=[]
  for j in range(30):
   a=j/30*TAU;t=.51+.37*math.sin(a);inner.append((base[0]+side*.22*t+math.cos(a)*.075,base[1]+.78*t))
  face_patch('Inset salmon ear lining',inner,lambda x,y:base[2]+.025*((y-base[1])/.78)+.055*max(0,math.sin(math.pi*((y-base[1])/.78)))**.65+.020,bone,'#eeb59d','skin')
  arm='armL' if side<0 else 'armR';capsule('Soft continuous forearm',[(side*.36,.98,.03),(side*.32,.58,.25)],.12,arm,'fur',fur,12)
  ellipsoid('Hugging front paw',(side*.3,.58,.245),(.145,.13,.12),arm,'fur',fur,12,20,13)
  leg='legL' if side<0 else 'legR';ellipsoid('Seated hind foot',(side*.235,.18,.14),(.18,.16,.27),leg,'fur',fur,12,22,14);toe_lines((side*.235,.18,.14),leg)
 ellipsoid('Cotton tail',(0,.51,-.36),(.18,.19,.18),'tail','fur','#f9e9ca',12,20,14)

def make_monkey():
 begin('monkey',{'body':(None,(0,0,0)),'head':('body',(0,1.22,.01)),'legL':('body',(-.21,.49,0)),'legR':('body',(.21,.49,0)),'armL':('body',(-.38,.94,.02)),'armR':('body',(.38,.94,.02)),'earL':('head',(-.49,1.25,.01)),'earR':('head',(.49,1.25,.01)),'tail':('body',(0,.52,-.31))})
 fur='#a36a3e';skin='#efbd83'
 ellipsoid('Soft tapered monkey torso',(0,.72,0),(.38,.5,.29),'body','fur',fur,13,28,20,lambda x,y,z,nx,ny,nz:(x*(1-.1*ny),y,z))
 belly=pear_surface((0,.72,0),(.38,.5,.29),.1,0);ellipse_patch('Cream tummy',0,.71,.235,.32,belly,'body',skin,'fur')
 face=sculpt_head('Round continuous monkey skull',(0,1.28,.015),(.49,.46,.37),'head',fur,13,.025,.035)
 # Curved peach face mask with two upper lobes, smooth cheeks and rounded chin.
 outline=[]
 for i in range(64):
  a=i/64*TAU;xx=.405*math.cos(a);yy=.35*math.sin(a)
  if yy>0:yy-=.115*math.exp(-(xx/.12)**2)
  outline.append((xx,1.29+yy))
 face_patch('Peach heart face',outline,lambda x,y:face(x,y)+.005,'head',skin,'skin')
 eyes_and_smile(0,1.355,.94,lambda x,y:face(x,y)+.016,'head','monkey')
 for side in [-1,1]:
  ear='earL'if side<0 else'earR';ellipsoid('Sculpted outer ear',(side*.49,1.28,.005),(.195,.22,.115),ear,'fur',fur,13,24,16)
  ellipsoid('Recessed warm ear bowl',(side*.51,1.28,.104),(.123,.145,.022),ear,'skin','#e5a771',-1,22,14)
  arm='armL'if side<0 else'armR';p=bezier((side*.36,1.02,.02),(side*.58,.83,.02),(side*.47,.61,.2),(side*.35,.58,.27),18);tube('Curved continuous arm',p,[.09+.04*math.sin(i/18*math.pi) for i in range(19)],arm,'fur',fur,13,14)
  ellipsoid('Rounded palm',(side*.34,.59,.28),(.13,.13,.12),arm,'skin',skin,-1,20,14)
  for j in range(3):tube('Subtle finger seam',[(side*.34+(.055-j*.045),.57,.389),(side*.34+(.055-j*.045),.62,.392)],.005,arm,'skin','#c98c57',-1,6)
  leg='legL'if side<0 else'legR';capsule('Bent soft leg',[(side*.22,.57,-.02),(side*.24,.19,.05)],.145,leg,'fur',fur,13)
  ellipsoid('Wide monkey toes',(side*.24,.15,.15),(.18,.135,.23),leg,'skin',skin,-1,22,14);toe_lines((side*.24,.15,.11),leg,'#c58f5d',.85)
 # Continuous thick curl with a taper at the terminal hook, visible in every side view.
 pts=bezier((0,.53,-.29),(-.45,.48,-.47),(-.82,.63,-.42),(-.75,.97,-.38),16)
 for i in range(24):
  a=math.pi*.86-i/23*math.pi*1.75;r=.245*(1-i/23*.58);pts.append((-.55+math.cos(a)*r,1.0+math.sin(a)*r,-.4))
 tube('Continuous coiled monkey tail',pts,[.105*(1-i/(len(pts)-1)*.5) for i in range(len(pts))],'tail','fur',fur,13,14)
 for x,end in [(-.11,(-.08,1.9,.01)),(.015,(.09,1.86,.0)),(.11,(.17,1.78,.02))]:
  p=bezier((x,1.66,0),(x-.05,1.81,.03),(end[0]-.04,end[1],.015),end,10);tube('Soft swept hair tuft',p,[.08*(1-i/10)**.65+.003 for i in range(11)],'head','fur',fur,13,12)

def make_penguin():
 begin('penguin',{'body':(None,(0,0,0)),'head':('body',(0,1.1,0)),'legL':('body',(-.2,.16,.08)),'legR':('body',(.2,.16,.08)),'armL':('body',(-.38,.96,0)),'armR':('body',(.38,.96,0))})
 dark='#4b4b50'
 # Single uninterrupted egg silhouette: no stacked head ball / belly ball.
 ellipsoid('One piece pear silhouette',(0,.84,0),(.47,.7,.36),'body','fur',dark,14,38,28,lambda x,y,z,nx,ny,nz:(x*(1-.12*ny),y,z*(1-.03*ny)))
 front=pear_surface((0,.84,0),(.47,.7,.36),.12,.03)
 outline=[]
 for i in range(60):
  a=i/60*TAU;x=.365*math.cos(a);yy=.56*math.sin(a)
  if yy>.24:yy-=.17*math.exp(-(x/.095)**2)
  outline.append((x,.84+yy))
 face_patch('Continuous cream bib and facial mask',outline,lambda x,y:front(x,y)+.007,'body','#f9e9cc','fur')
 for side in [-1,1]:
  x=side*.18;y=1.19;z=front(x,y)+.035
  ellipsoid('Inset oval penguin eye',(x,y,z),(.063,.09,.018),'body','enamel','#211d18',-1,20,12)
  ellipsoid('Penguin eye highlight',(x-.019,y+.033,z+.017),(.018,.025,.004),'body','light','#fffaf1',-1,12,8)
  ellipse_patch('Warm penguin cheek',side*.29,1.055,.065,.045,lambda x,y:front(x,y)+.025,'body','#efbc99')
  arm='armL'if side<0 else'armR';vs=[];fs=[];uv=[]
  for j in range(15):
   t=j/14;cx=side*(.39+.30*t);cy=1.04-.42*t;cz=-.015+.07*t;w=.145*math.sin(math.pi*t)**.55+.012
   for i in range(15):
    a=i/14*TAU;vs.append((cx+side*math.sin(a)*w*.6,cy+math.sin(a)*w*.65,cz+math.cos(a)*w*.46));uv.append((i/14,t))
  for j in range(14):
   for i in range(14):
    a=j*15+i;fs.append((a,a+15,a+16,a+1) if side>0 else (a,a+1,a+16,a+15))
  mesh('Tapered swept flipper',vs,fs,arm,'fur',dark,14,uv)
  leg='legL'if side<0 else'legR';ellipsoid('Soft orange webbed foot',(side*.19,.115,.13),(.19,.09,.23),leg,'skin','#e4a23c',-1,22,12)
  for dx in [-.055,.055]:tube('Webbed toe crease',[(side*.19+dx,.169,.22),(side*.19+dx,.147,.31)],.006,leg,'skin','#c58226',-1,6)
 # Beak is a small open wedge with softly bevelled lip, rather than a huge orange sphere.
 z=front(0,1.075)+.03
 ellipsoid('Upper softened beak',(0,1.09,z+.06),(.115,.072,.115),'body','skin','#efa92d',-1,24,14,lambda x,y,z,nx,ny,nz:(x*(.9+.1*nz),y*.85,z))
 ellipsoid('Beak mouth opening',(0,1.035,z+.14),(.074,.042,.016),'body','skin','#8c3b10',-1,22,12)
 ellipsoid('Lower golden beak lip',(0,1.01,z+.085),(.091,.038,.08),'body','skin','#e9a13a',-1,22,12)
 ellipsoid('Tiny tail',(0,.34,-.32),(.15,.11,.19),'body','fur',dark,14,18,12)

def make_ranger():
 begin('ranger',{'body':(None,(0,0,0)),'head':('body',(0,1.53,0)),'legL':('body',(-.18,.66,0)),'legR':('body',(.18,.66,0)),'armL':('body',(-.34,1.23,0)),'armR':('body',(.34,1.23,0)),'hat':('head',(0,1.9,0)),'backpack':('body',(0,1.08,-.3))})
 skin='#edbd91';cloth='#66784a';cream='#f4e4be';hair='#62402a'
 ellipsoid('Tailored shirt torso',(0,1.02,0),(.33,.4,.225),'body','cloth',cream,-1,28,20,lambda x,y,z,nx,ny,nz:(x*(1+.08*ny),y,z))
 rounded('Overalls sculpted bib',(0,.99,.22),(.49,.43,.075),.06,'body','cloth',cloth,segments=5)
 rounded('Overalls hip and waist',(0,.79,.005),(.62,.24,.43),.095,'body','cloth',cloth,segments=5)
 for side in [-1,1]:
  strap=bezier((side*.205,.9,.271),(side*.22,1.18,.272),(side*.22,1.4,.09),(side*.23,1.25,-.21),20);tube('Canvas shoulder strap',strap,.043,'body','cloth','#70814f',-1,8)
  rounded('Square overall brass buckle',(side*.205,1.2,.277),(.09,.09,.028),.014,'body','metal','#bba56e',9,3)
  rounded('Front utility pocket',(side*.13,1.01,.269),(.19,.17,.032),.026,'body','cloth','#71844d',segments=4)
  tube('Pocket stitched top',[(side*.13-.074,1.076,.29),(side*.13+.074,1.076,.29)],.004,'body','cloth','#c0bb80',-1,5)
  # Inset shirt collar and rolled sleeves connect to anatomically small forearms.
  p=[(side*.03,1.385,.14),(side*.18,1.34,.2),(side*.11,1.24,.255),(side*.02,1.3,.26)];mesh('Open folded collar',p,[(0,1,2,3)]if side<0 else[(3,2,1,0)],'body','cloth','#fff2cf')
  arm='armL'if side<0 else'armR'
  # The upper sleeve now begins inside the torso and stays open/full-width at
  # the cuff. A capsule pinched to zero at both ends made floating ball joints.
  sleeve=bezier((side*.26,1.285,-.01),(side*.355,1.31,0),(side*.42,1.15,.025),(side*.425,1.015,.046),16)
  tube('Continuous tailored shoulder and sleeve',sleeve,[.108+.020*math.sin(i/16*math.pi)-.007*i/16 for i in range(17)],arm,'cloth',cream,-1,20)
  ring('Soft folded sleeve hem',(side*.425,1.025,.044),(side*.12,-1,.16),.102,.018,arm,'cloth','#dfcc9e',-1,24,7)
  # A full-radius skin section overlaps inside the cloth; its wrist flows into
  # the palm instead of ending in another pointed capsule and visible gap.
  forearm=bezier((side*.424,1.075,.035),(side*.44,.98,.052),(side*.464,.84,.091),(side*.45,.765,.104),12)
  tube('Continuous relaxed forearm',forearm,[.076-.008*i/12+.003*math.sin(i/12*math.pi) for i in range(13)],arm,'skin',skin,-1,18)
  ellipsoid('Small relaxed hand',(side*.45,.72,.11),(.095,.115,.075),arm,'skin',skin,-1,20,14)
  ellipsoid('Hand thumb',(side*.39,.75,.15),(.038,.058,.04),arm,'skin',skin,-1,14,10)
  for j in range(3):tube('Hand finger crease',[(side*.45+(.03-j*.03),.69,.18),(side*.45+(.03-j*.03),.735,.187)],.0035,arm,'skin','#ca9068',-1,5)
  leg='legL'if side<0 else'legR';capsule('Soft trouser leg',[(side*.17,.75,.005),(side*.19,.23,.025)],.135,leg,'cloth',cloth,-1,18)
  ring('Folded trouser cuff',(side*.19,.295,.028),(0,1,0),.128,.026,leg,'cloth','#9caa71',-1,20,7)
  rounded('Leather hiking boot',(side*.19,.145,.092),(.30,.24,.48),.105,leg,'rubber','#74543a',segments=5)
  rounded('Boot sole',(side*.19,.047,.103),(.315,.065,.49),.03,leg,'rubber','#443b2d',segments=4)
  for j in range(3):tube('Boot lace',[(side*.19-.082,.247-j*.019,.18+j*.043),(side*.19+.082,.247-j*.019,.18+j*.043)],.008,leg,'cloth','#c6aa75',-1,6)
 # Belt wraps the entire waist and has an actual recessed square buckle.
 ring('Waist belt',(0,.80,0),(0,1,0),.3,.033,'body','cloth','#67533a',-1,36,8)
 rounded('Belt buckle',(0,.79,.263),(.135,.1,.03),.012,'body','metal','#d2b16c',9,3);rounded('Belt buckle recess',(0,.79,.282),(.084,.049,.012),.008,'body','skin','#625339',segments=3)
 ellipsoid('Neck',(0,1.37,0),(.13,.14,.12),'head','skin',skin,-1,20,12)
 face=sculpt_head('Young ranger continuous face',(0,1.64,.015),(.355,.385,.305),'head',skin,-1,.023,.022)
 # A close scalp cap follows the head; the front hairline is formed by sculpted tapered locks.
 vs=[];fs=[];uv=[];cols=36;rows=14
 for j in range(rows+1):
  for i in range(cols+1):
   a=(i/cols-.5)*TAU;front=math.cos(a);theta=j/rows*(1.0 if front>.2 else 1.72)
   vs.append((.365*math.sin(theta)*math.sin(a),1.64+.397*math.cos(theta),.015+.315*math.sin(theta)*math.cos(a)));uv.append((i/cols,j/rows))
 for j in range(rows):
  for i in range(cols):a=j*(cols+1)+i;fs.append((a,a+cols+1,a+cols+2,a+1))
 mesh('Sculpted chestnut hair cap',vs,fs,'head','fur',hair)
 for side in [-1,1]:
  ellipsoid('Small child ear',(side*.35,1.595,.015),(.086,.12,.064),'head','skin',skin,-1,20,14)
  ellipsoid('Ear inner fold',(side*.385,1.595,.056),(.038,.068,.009),'head','skin','#d59a74',-1,16,10)
 for x,endy in [(-.25,1.73),(-.12,1.76),(.015,1.77),(.14,1.8),(.25,1.75)]:
  p=bezier((x*.65,1.96,.16),(x-.02,1.94,.27),(x-.06,endy+.1,.3),(x,endy,.29),12);tube('Swept forehead hair lock',p,[.074*(1-i/12)**.55+.003 for i in range(13)],'head','fur',hair,-1,12)
 eyes_and_smile(0,1.675,.68,face,'head','ranger')
 # Straw brim is a waved continuous annulus, not a flat cylinder.
 vs=[];fs=[];uv=[];segments=64;rings=5
 for j in range(rings+1):
  t=j/rings;r=.29+.265*t
  for i in range(segments+1):
   a=i/segments*TAU;vs.append((r*math.sin(a),1.985-.045*t+.038*math.cos(a*2)*t*t,r*.88*math.cos(a)));uv.append((i/segments,t))
 for j in range(rings):
  for i in range(segments):a=j*(segments+1)+i;fs.append((a,a+segments+1,a+segments+2,a+1))
 brim=mesh('Broad softly curved straw brim',vs,fs,'hat','cloth','#d6ba7b');mod=brim.modifiers.new('Real brim thickness','SOLIDIFY');mod.thickness=.027;bpy.context.view_layer.objects.active=brim;bpy.ops.object.modifier_apply(modifier=mod.name)
 ellipsoid('Indented straw crown',(0,2.08,0),(.345,.22,.30),'hat','cloth','#dec48b',-1,40,22,lambda x,y,z,nx,ny,nz:(x,y-.045*math.exp(-(nx/.5)**2-(nz/.7)**2)*max(ny,0),z))
 # Hat band conforms around the crown, with repeated straw weave ridges.
 for rr,yy in [(.34,2.02),(.348,2.05),(.34,2.08)]:
  pts=[(rr*math.sin(i/48*TAU),yy,rr*.86*math.cos(i/48*TAU)) for i in range(49)];tube('Forest green woven hat band',pts,.021,'hat','cloth','#416548',-1,8)
 for rr in [.38,.42,.46,.5,.54]:
  t=(rr-.29)/.265;pts=[(rr*math.sin(i/64*TAU),1.985-.045*t+.038*math.cos(i/64*TAU*2)*t*t+.017,rr*.88*math.cos(i/64*TAU))for i in range(65)];tube('Fine concentric straw weave',pts,.0038,'hat','cloth','#b89b61',-1,5)
 # Backpack shell, seam, flap, buckles and rolled blanket read on the rear 360-degree view.
 rounded('Canvas backpack',(0,1.035,-.31),(.50,.65,.28),.095,'backpack','cloth','#8c8056',segments=5)
 rounded('Backpack front pocket',(0,.97,-.49),(.34,.28,.11),.037,'backpack','cloth','#a09160',segments=4)
 rounded('Backpack flap',(0,1.29,-.38),(.54,.14,.36),.06,'backpack','cloth','#a39762',segments=4)
 for side in [-1,1]:
  rounded('Leather bag strap',(side*.13,1.07,-.55),(.045,.29,.016),.012,'backpack','cloth','#705337',segments=3)
  rounded('Bag buckle',(side*.13,1.09,-.57),(.075,.065,.015),.012,'backpack','metal','#bfa369',9,3)
 tube('Rolled blanket',[(-.31,1.41,-.33),(.31,1.41,-.33)],.105,'backpack','cloth','#859563',-1,24)
 for xx in [-.32,.32]:
  for rr in [.032,.062,.091]:ring('Blanket spiral stitching',(xx,1.41,-.33),(1,0,0),rr,.004,'backpack','cloth','#5d7147',-1,20,5)

def rounded_rect_outline(cx,cy,w,h,r,n=6):
 points=[]
 for xx,yy,aa in [(cx+w/2-r,cy+h/2-r,0),(cx-w/2+r,cy+h/2-r,90),(cx-w/2+r,cy-h/2+r,180),(cx+w/2-r,cy-h/2+r,270)]:
  for j in range(n+1):
   a=math.radians(aa+j/n*90);points.append((xx+r*math.cos(a),yy+r*math.sin(a)))
 return points

def glass_panel(name,outline,surface,bone='body',alpha=.35):
 obj=face_patch(name,outline,surface,bone,'#82a6b3','glass',alpha)
 return obj

def make_bus():
 bones={'body':(None,(0,0,0)),'door':('body',(1.39,.83,1.94)),'ramp':('body',(1.4,.6,1.35)), 'rack':('body',(0,3.14,-.8)),'cooler':('body',(0,3.36,-1.35)),'tools':('body',(1.4,1.5,-1.1)),'winchGuard':('body',(0,.8,2.9)),'tyres':('body',(0,0,0)),'careKit':('body',(0,3.22,-1.8))}
 for side in [-1,1]:
  for axle in [-1,1]:
   steer=f'steer_{side}_{axle}';wheel=f'wheel_{side}_{axle}';p=(side*1.23,.55,axle*1.7);bones[steer]=('body',p);bones[wheel]=(steer,p)
 begin('bus',bones)
 green='#416b45';cream='#f3dfae';gold='#d4a241';dark='#2c3e33'
 body=rounded('Rounded enamel body shell',(0,.98,0),(2.63,1.16,5.28),.23,'body','enamel',green,7,6)
 # Real wheel-arch cavities cut the manufactured shell, rather than wheels sitting on a solid rectangular slab.
 for z in [-1.7,1.7]:
  bpy.ops.mesh.primitive_cylinder_add(vertices=40,radius=.625,depth=3.4,location=C((0,.55,z)));cut=bpy.context.object;cut.rotation_euler[1]=math.pi/2;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
  bpy.context.view_layer.objects.active=body;m=body.modifiers.new('Actual curved wheel opening','BOOLEAN');m.operation='DIFFERENCE';m.object=cut
  try:bpy.ops.object.modifier_apply(modifier=m.name)
  except:pass
  bpy.data.objects.remove(cut,do_unlink=True)
 # Hollow the passenger cabin; the window view sees actual seats and floor,
 # and an open passenger door does not reveal a solid body block.
 for name,center,size in [('Cabin cavity',(0,1.52,-.06),(2.30,.99,4.88)),('Passenger entry',(1.35,1.14,1.39),(.65,1.10,1.06))]:
  bpy.ops.mesh.primitive_cube_add(size=1,location=C(center));cut=bpy.context.object;cut.dimensions=(size[0],size[2],size[1]);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
  bpy.context.view_layer.objects.active=body;m=body.modifiers.new(name,'BOOLEAN');m.operation='DIFFERENCE';m.object=cut;bpy.ops.object.modifier_apply(modifier=m.name);bpy.data.objects.remove(cut,do_unlink=True)
 rounded('Dark undercarriage',(0,.43,0),(2.16,.25,4.8),.10,'body','rubber','#334339',segments=4)
 # High rounded cream roof and the surrounding upper window frame.
 rounded('Thick continuous cream roof',(0,2.90,-.04),(2.77,.48,5.44),.235,'body','enamel',cream,segments=7)
 for side in [-1,1]:
  rounded('Long cream waist stripe',(side*1.32,1.50,0),(.08,.18,5.21),.035,'body','enamel',cream,segments=4)
  rounded('Upper green glazing rail',(side*1.30,2.69,-.05),(.13,.15,5.10),.055,'body','enamel',green,7,5)
  for z in [-2.36,-1.32,-.24,.84,2.25]:
   if side==1 and z==.84:continue
   rounded('Slender window pillar',(side*1.30,2.10,z),(.14,1.26,.105),.045,'body','enamel',green,7,4)
  # Side glazing patches follow a slightly convex exterior, complete with real interior seats behind.
  for i,z in enumerate([-1.87,-.79,.29,1.35]):
   if side==1 and i==3:continue
   outline=rounded_rect_outline(z,2.10,.96,1.05,.11,5)
   verts=[]
   for zz,yy in outline:verts.append((side*(1.322+.012*(1-((yy-2.1)/.6)**2)),yy,zz))
   center=(side*1.34,2.1,z);vs=[center]+verts;faces=[(0,i+1,(i+1)%len(verts)+1)for i in range(len(verts))]
   if side>0:faces=[tuple(reversed(f))for f in faces]
   mesh('Curved side window',vs,faces,'body','glass','#789eac',-1,alpha=.56)
   # Very subtle diagonal white sky reflection, an actual thin surface not a pasted full-window image.
   refl=[(side*1.35,2.54,z-.33),(side*1.35,2.54,z-.15),(side*1.35,1.95,z+.25),(side*1.35,1.91,z+.15)]
   mesh('Soft side glass reflection',refl,[(0,1,2,3)]if side>0 else[(3,2,1,0)],'body','glass','#d0e4df',-1,alpha=.13)
 # Front face is rounded and windshield slopes back naturally at the top.
 rounded('Front upper cream brow',(0,2.74,2.44),(2.58,.23,.23),.10,'body','enamel',cream,segments=6)
 for side in [-1,1]:rounded('Front sculpted A pillar',(side*1.17,2.13,2.47),(.15,1.15,.20),.07,'body','enamel',cream,segments=5)
 front=lambda x,y:2.57-(y-2.1)*.13-.115*(x/1.2)**2
 outline=rounded_rect_outline(0,2.12,2.30,1.10,.20,7)
 glass_panel('Large curved panoramic windshield',outline,front,'body',.58)
 tube('Windshield rubber seal',[(x,y,front(x,y)+.006)for x,y in outline+[outline[0]]],.034,'body','rubber','#324c3e',-1,8)
 rounded('Rear cream glass surround',(0,2.11,-2.49),(2.48,1.2,.16),.12,'body','enamel',cream,segments=5)
 rear_outline=rounded_rect_outline(0,2.12,2.22,.94,.15,6);verts=[(x,y,-2.585)for x,y in rear_outline];mesh('Rear panoramic glazing',[(0,2.12,-2.59)]+verts,[(0,(i+1)%len(verts)+1,i+1)for i in range(len(verts))],'body','glass','#789eac',-1,alpha=.56)
 for x in [-.56,.56]:
  tube('Windshield wiper arm',[(x*.55,1.68,front(x,1.68)+.07),(x,1.87,front(x,1.87)+.07)],.022,'body','rubber','#353e38',-1,8)
  tube('Rubber windshield wiper blade',[(x-.25,1.85,front(x-.25,1.85)+.08),(x+.25,1.9,front(x+.25,1.9)+.08)],.026,'body','rubber','#303c35',-1,8)
 for z in [-.95,1.0]:rounded('Low cream roof ventilation hatch',(0,3.17,z),(.93,.18,.66),.083,'body','enamel','#e8d3a0',segments=5)
 # Interior floor, separate cushioned seats, backs, head rolls, legs and steering wheel.
 rounded('Warm interior floor',(0,1.02,0),(2.24,.13,4.73),.04,'body','cloth','#a18961',segments=3)
 for side in [-1,1]:
  for z in [-1.78,-.67,.43]:
   rounded('Cushioned passenger seat',(side*.71,1.28,z),(.66,.20,.67),.09,'body','cloth','#bfa478',8,5)
   back=rounded('Soft contoured seat back',(side*.71,1.64,z-.25),(.66,.70,.20),.095,'body','cloth','#c9ae82',8,5)
   tube('Seat metal support',[(side*.71,1.0,z),(side*.71,1.25,z)],.032,'body','metal','#59715c',-1,8)
 rounded('Drivers cream chair',(-.65,1.35,1.61),(.68,.22,.62),.09,'body','cloth','#bfa478',8,5);rounded('Driver seat back',(-.65,1.70,1.37),(.65,.68,.19),.09,'body','cloth','#c9ae82',8,5)
 rounded('Rounded dashboard',(0,1.69,2.13),(2.04,.25,.42),.095,'body','enamel','#56724b',segments=5)
 ring('Driver steering wheel',(-.66,1.90,1.97),(0,.5,1),.19,.023,'body','rubber','#3d4738',-1,28,8)
 tube('Steering column',[(-.66,1.65,2.02),(-.66,1.90,1.97)],.035,'body','metal','#6c7967',-1,8)
 for side in [-1,1]:
  tube('Mirror curved bracket',bezier((side*1.25,2.25,2.25),(side*1.48,2.3,2.30),(side*1.60,2.2,2.47),(side*1.60,2.04,2.5),10),.05,'body','metal',dark,-1,10)
  rounded('Side mirror sculpted housing',(side*1.62,2.02,2.52),(.23,.53,.25),.11,'body','enamel',green,7,6)
  rounded('Mirror reflective inset',(side*1.62,2.03,2.664),(.15,.40,.018),.055,'body','metal','#98b3ae',segments=5)
  ring('Warm headlight brass bezel',(side*.91,1.16,2.66),(0,0,1),.225,.033,'body','metal','#d9b25d',9,32,8)
  ellipsoid('Convex warm lamp glass',(side*.91,1.16,2.68),(.194,.194,.065),'body','light','#fff1bf',-1,24,16)
  rounded('Front orange indicator',(side*1.00,.76,2.87),(.29,.15,.06),.045,'body','enamel','#d99427',segments=5)
  rounded('Rear tail lamp',(side*.99,1.03,-2.67),(.20,.30,.075),.07,'body','enamel','#c85d39',segments=5)
 for yy in [.99,1.14,1.29]:rounded('Rounded radiator vent',(0,yy,2.66),(.66,.07,.05),.034,'body','rubber','#253e31',segments=5)
 rounded('Cream bumper front',(0,.76,2.68),(2.76,.33,.33),.145,'body','enamel',cream,segments=6)
 rounded('Cream bumper rear',(0,.74,-2.68),(2.70,.30,.25),.12,'body','enamel',cream,segments=6)
 # Actual low-mounted winch, grooved spool, fairlead, two towing eyes and hanging hook.
 rounded('Winch dark mounting cradle',(0,.66,2.93),(1.31,.25,.55),.09,'body','metal','#4a5245',segments=4)
 tube('Steel winch drum',[(-.36,.74,3.05),(.36,.74,3.05)],.18,'body','metal','#919e98',-1,28)
 for x in [-.4,.4]:tube('Winch side flanges',[(x-.035,.74,3.05),(x+.035,.74,3.05)],.25,'body','metal','#6a776f',-1,24)
 for i in range(18):ring('Separate steel cable coils',(-.33+i*.039,.74,3.05),(1,0,0),.183,.017,'body','metal','#b5bdb3',-1,20,6)
 tube('Winch lower fairlead',[(-.46,.53,3.29),(.46,.53,3.29)],.05,'body','metal','#a3aaa0',-1,16)
 for x in [-.69,.69]:
  ring('Silver towing eye',(x,.59,2.95),(0,0,1),.12,.028,'body','metal','#bdc2b5',-1,24,8)
  p=bezier((x,.55,3.0),(x,.25,3.03),(x+.14,.32,3.03),(x+.10,.47,3.03),16);tube('Golden rescue hook',p,.047,'body','metal',gold,9,10)
 p=bezier((0,.73,3.25),(0,.4,3.34),(.12,.25,3.37),(.18,.44,3.35),20);tube('Main hanging winch hook',p,.048,'body','metal',gold,9,12)
 # Exactly two axles, tyres with continuous toroidal shoulders, warm rim and hub bolts.
 for side in [-1,1]:
  for axle in [-1,1]:
   bone=f'wheel_{side}_{axle}';c=(side*1.23,.55,axle*1.7)
   vs=[];fs=[];uv=[];seg=36;rows=12
   for j in range(rows+1):
    a=j/rows*TAU;xx=c[0]+.19*math.sin(a);rad=.435+.103*math.cos(a)
    for i in range(seg+1):
     theta=i/seg*TAU;vs.append((xx,c[1]+rad*math.sin(theta),c[2]+rad*math.cos(theta)));uv.append((i/seg,j/rows))
   for j in range(rows):
    for i in range(seg):a=j*(seg+1)+i;fs.append((a,a+seg+1,a+seg+2,a+1))
   mesh('Continuous rounded tyre carcass',vs,fs,bone,'rubber','#393c34',-1,uv)
   for offset,rad,col in [(.21,.345,'#b98c45'),(.235,.29,'#e0bb72')]:tube('Recessed warm wheel rim',[(c[0]+side*(offset-.016),c[1],c[2]),(c[0]+side*(offset+.016),c[1],c[2])],rad,bone,'metal',col,9,32)
   ellipsoid('Sculpted convex warm hubcap',(c[0]+side*.23,c[1],c[2]),(.055,.27,.27),bone,'metal','#d8b16a',9,24,16)
   ring('Wheel rim lip',(c[0]+side*.254,c[1],c[2]),(1,0,0),.305,.016,bone,'metal','#f0cf88',9,32,6)
   for i in range(6):
    a=i/6*TAU;ellipsoid('Inset hub bolt',(c[0]+side*.275,c[1]+math.sin(a)*.155,c[2]+math.cos(a)*.155),(.014,.022,.022),bone,'metal','#8f7d56',-1,10,7)
   for i in range(24):
    a=i/24*TAU;p=[(c[0]-.10,c[1]+.539*math.sin(a),c[2]+.539*math.cos(a)),(c[0]+.1,c[1]+.539*math.sin(a+.045),c[2]+.539*math.cos(a+.045))];tube('Subtle tread groove',p,.008,bone,'rubber','#525245',-1,5)
 # Passenger door: framed glazing and floor step rotate around an actual hinge.
 door_outline=rounded_rect_outline(1.39,1.80,1.05,1.84,.12,6)
 for z,yy in [(1.39-.525,1.8),(1.39+.525,1.8)]:rounded('Golden passenger door side',(1.40,yy,z),(.12,1.82,.12),.055,'door','enamel','#dcae48',segments=5)
 for yy in [.89,2.71]:rounded('Golden passenger door top bottom',(1.40,yy,1.39),(.12,.12,1.05),.055,'door','enamel','#e7bc57',segments=5)
 rounded('Door middle glazing divider',(1.43,1.8,1.40),(.08,1.68,.055),.023,'door','enamel',cream,segments=4)
 for z in [1.13,1.66]:
  vs=[(1.44,.99,z-.20),(1.44,2.6,z-.20),(1.44,2.6,z+.20),(1.44,.99,z+.20)];mesh('Clear passenger door glass',vs,[(0,1,2,3)],'door','glass','#8aabba',-1,alpha=.50)
 rounded('Door recessed pull handle',(1.52,1.45,.98),(.075,.21,.055),.026,'door','metal','#6a7051',segments=4)
 rounded('Entry step',(1.50,.63,1.39),(.44,.12,1.14),.045,'body','rubber','#9d8d68',segments=4)
 rounded('Fold-out loading ramp',(1.95,.24,1.39),(1.25,.12,1.0),.045,'ramp','metal','#b3a276',segments=4)
 # Visible upgrade modules remain independent toggles for existing game semantics.
 rounded('Roof rescue rack',(0,3.18,-.8),(1.95,.09,2.50),.04,'rack','cloth','#ae9264',segments=3)
 for x in [-.97,.97]:tube('Rack side rail',[(x,3.4,.45),(x,3.4,-2.05)],.035,'rack','metal','#cbad6d',9,8)
 rounded('Low-profile cooling box',(0,3.39,-1.35),(1.28,.32,1.30),.105,'cooler','enamel','#a4c8be',segments=6);rounded('Cooling insulated lid',(0,3.57,-1.35),(1.35,.08,1.37),.035,'cooler','enamel',cream,segments=4)
 rounded('Care kit',(0,3.25,-1.80),(1.07,.28,.65),.08,'careKit','enamel','#80a18b',segments=4)
 rounded('Side tool board',(1.40,1.70,-1.18),(.09,1.15,.99),.06,'tools','cloth','#b09059',segments=5)
 tube('Mounted shovel handle',[(1.48,1.2,-1.4),(1.48,2.19,-1.4)],.032,'tools','cloth','#b18e56',-1,8)
 rounded('Mounted steel shovel',(1.49,1.2,-1.40),(.085,.32,.25),.065,'tools','metal','#a7b0a4',segments=5)
 for rr in [.18,.21,.24]:ring('Mounted spare rescue rope',(1.49,1.85,-1.02),(1,0,0),rr,.021,'tools','cloth','#d6ae61',-1,28,7)
 for side in [-1,1]:tube('Upgrade winch curved guard',bezier((side*.8,.6,3.0),(side*.82,1.16,3.0),(side*.64,1.25,3.0),(side*.48,1.25,3.0),16),.055,'winchGuard','metal',green,7,10)
 # Optional wheel hub upgrade geometry does not duplicate an extra axle.
 for side in [-1,1]:
  for z in [-1.7,1.7]:ring('Upgrade gold hub accent',(side*1.53,.55,z),(1,0,0),.19,.017,'tyres','metal','#e7c87b',9,28,6)

# -------- Packed production mesh library --------
# The tiny LZ codec is defined here and in ReferenceHeroes.ts, rather than relying
# on browser-only decompression APIs. This keeps the initial WeChat package small.
def lz_pack(raw):
 out=bytearray();literals=bytearray();latest={};i=0
 def flush():
  while literals:
   chunk=literals[:128];del literals[:128];out.append(len(chunk)-1);out.extend(chunk)
 while i<len(raw):
  key=raw[i:i+4] if i+4<=len(raw) else None;prev=latest.get(key) if key else None
  if key:latest[key]=i
  length=0
  if prev is not None and 0<i-prev<=65535:
   lim=min(130,len(raw)-i)
   while length<lim and raw[prev+length]==raw[i+length]:length+=1
  if length>=4:
   flush();out.append(128+(length-3));out.extend(struct.pack('<H',i-prev))
   for k in range(1,length):
    if i+k+4<=len(raw):latest[raw[i+k:i+k+4]]=i+k
   i+=length
  else:literals.append(raw[i]);i+=1
  if len(literals)==128:flush()
 flush();return bytes(out)

def lz_unpack(data,size):
 out=bytearray();i=0
 while i<len(data):
  token=data[i];i+=1
  if token<128:
   n=token+1;out.extend(data[i:i+n]);i+=n
  else:
   n=token-128+3;offset=struct.unpack_from('<H',data,i)[0];i+=2
   for _ in range(n):out.append(out[-offset])
 if len(out)!=size:raise ValueError('Invalid packed length')
 return bytes(out)

def clamp(v,a,b):return max(a,min(b,v))

def packed_channels(values,channels,width,delta=True):
 """Byte-plane delta coding preserves every quantized value, with compact runs."""
 out=bytearray();mask=(1<<(width*8))-1
 for channel in range(channels):
  encoded=[];last=0
  for i in range(channel,len(values),channels):
   value=values[i]&mask;encoded.append((value-last)&mask if delta else value);last=value
  for byte in range(width):out.extend((v>>(byte*8))&255 for v in encoded)
 return out
def fallback_uv(pos,n):
 # World-scaled triplanar coordinate, then folded into a single atlas cell.
 ax=max(range(3),key=lambda k:abs(n[k]))
 a,b=(0,2) if ax==1 else ((0,1)if ax==2 else(2,1))
 return ((pos[a]*.38)%1,(pos[b]*.38)%1)

def export_library():
 library={'version':2,'codec':'delta-planes-lz128','coordinateSystem':'cocos-y-up-positive-z-front','heroes':{}}
 counts={};total_raw=0;total_pack=0
 for hero,entry in ALL_HERO.items():
  buckets={}
  for o in entry['objects']:
   info=MESH_INFO[o.name];bone=info['bone'];family=info['family'];key=(bone,family)
   bucket=buckets.setdefault(key,{'vertices':[],'indices':[],'lookup':{}})
   me=o.data;me.calc_loop_triangles();normal_matrix=o.matrix_world.to_3x3().inverted().transposed();uvlayer=me.uv_layers.active
   origin=entry['bones'][bone]['position']
   for tri in me.loop_triangles:
    # Degenerate pole triangles do not contribute to the production library.
    points=[o.matrix_world@me.vertices[me.loops[li].vertex_index].co for li in tri.loops]
    if (points[1]-points[0]).cross(points[2]-points[0]).length<1e-10:continue
    for li,p in zip(tri.loops,points):
     root=CC(p);position=tuple(root[k]-origin[k]for k in range(3))
     normal=CC((normal_matrix@me.corner_normals[li].vector).normalized())
     slot=info['slot']
     if slot>=0:
      uv=tuple(uvlayer.data[li].uv)if uvlayer else fallback_uv(root,normal)
      col=slot%4;row=slot//4;u=(col+.05+.90*clamp(uv[0],0,1))/4;v=1-(row+.95-.90*clamp(uv[1],0,1))/4
      # Mild local occlusion retains pure material colour without double tinting.
      ao=.97-.065*max(0,-normal[1]);color=(ao,ao,ao,info['alpha'])
     else:u=v=-1;color=(*info['color'],info['alpha'])
     vert=tuple(round(x,6)for x in (*position,*normal,u,v,*color));index=bucket['lookup'].get(vert)
     if index is None:index=len(bucket['vertices']);bucket['lookup'][vert]=index;bucket['vertices'].append(vert)
     bucket['indices'].append(index)
  bones=[]
  for name,b in entry['bones'].items():
   parent=b['parent'];parentpos=entry['bones'][parent]['position']if parent else(0,0,0)
   bones.append({'id':name,'parent':parent,'position':[round(b['position'][k]-parentpos[k],5)for k in range(3)]})
  meshes=[];nv=nt=0
  for (bone,family),b in buckets.items():
   verts=b['vertices'];indices=b['indices'];count=len(verts)
   if count>65535:raise ValueError(f'{hero} {bone} {family} exceeds 16-bit indices')
   minimum=[min(v[k]for v in verts)for k in range(3)];maximum=[max(v[k]for v in verts)for k in range(3)]
   center=[(a+b)/2 for a,b in zip(minimum,maximum)];extent=[max(.00001,(b-a)/2)for a,b in zip(minimum,maximum)]
   raw=bytearray()
   raw.extend(packed_channels([round(clamp((v[k]-center[k])/extent[k],-1,1)*32767)for v in verts for k in range(3)],3,2))
   raw.extend(packed_channels([round(clamp(v[k],-1,1)*127)for v in verts for k in range(3,6)],3,1))
   raw.extend(packed_channels([round(clamp(v[k],-1,1)*32767)for v in verts for k in range(6,8)],2,2))
   raw.extend(packed_channels([round(clamp(v[k],0,1)*255)for v in verts for k in range(8,12)],4,1))
   raw.extend(packed_channels(indices,1,2));packed=lz_pack(bytes(raw))
   assert lz_unpack(packed,len(raw))==bytes(raw)
   meshes.append({'bone':bone,'family':family,'vertices':count,'indices':len(indices),'center':[round(x,7)for x in center],'extent':[round(x,7)for x in extent],'rawBytes':len(raw),'data':base64.b64encode(packed).decode()})
   nv+=count;nt+=len(indices)//3;total_raw+=len(raw);total_pack+=len(packed)
  library['heroes'][hero]={'bones':bones,'meshes':meshes};counts[hero]={'vertices':nv,'triangles':nt,'meshGroups':len(meshes),'rigNodes':len(bones)}
 os.makedirs(os.path.dirname(RESOURCE),exist_ok=True)
 with open(RESOURCE,'w')as f:json.dump(library,f,separators=(',',':'))
 manifest={'formatVersion':2,'productionFile':os.path.relpath(RESOURCE,ROOT),'libraryBytes':os.path.getsize(RESOURCE),'sha256':hashlib.sha256(open(RESOURCE,'rb').read()).hexdigest(),'unpackedBytes':total_raw,'compressedBytes':total_pack,'heroes':counts,'referenceImages':['exec-0d48be40-e437-4701-adb4-68d19e847ae4.png','exec-cac209d9-157d-490c-b70b-bdfaa11a34ad.png','exec-83a0d4b5-6a96-4820-a651-fd5034d70d3d.png'],'authoring':'Original continuous parametric sculpt + rounded manufactured surfaces; no third-party mesh assets; independent animation joints.'}
 with open(os.path.join(OUT,'manifest.json'),'w')as f:json.dump(manifest,f,indent=2)
 print('HERO_MANIFEST',json.dumps(manifest),flush=True)
 return library

def point_camera(camera,target):camera.rotation_euler=(Vector(target)-camera.location).to_track_quat('-Z','Y').to_euler()

def setup_preview():
 scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=24;scene.cycles.use_denoising=False
 scene.render.resolution_x=1100;scene.render.resolution_y=1100;scene.render.resolution_percentage=100
 scene.render.image_settings.file_format='PNG';scene.render.film_transparent=False
 scene.world.color=(.4,.4,.4);scene.world.use_nodes=True;scene.world.node_tree.nodes['Background'].inputs[0].default_value=(.63,.68,.66,1);scene.world.node_tree.nodes['Background'].inputs[1].default_value=.24
 scene.view_settings.view_transform='AgX';scene.view_settings.look='AgX - Medium High Contrast';scene.view_settings.exposure=-.25
 bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.008));ground=bpy.context.object;ground.name='PREVIEW_GROUND';ground.data.materials.append(material('cloth','#e8e2cc'))
 for name,loc,energy,size,color in [('KEY',(-4,-6,8),700,5,(1,.87,.70)),('FILL',(5,-3,4),260,5,(.77,.87,1)),('RIM',(1,5,6),700,4,(1,.94,.78))]:
  bpy.ops.object.light_add(type='AREA',location=loc);l=bpy.context.object;l.name=name;l.data.energy=energy;l.data.shape='DISK';l.data.size=size;l.data.color=color;point_camera(l,(0,0,1))
 bpy.ops.object.camera_add(location=(3.7,-6.2,3.0));camera=bpy.context.object;scene.camera=camera;camera.data.type='ORTHO';camera.data.lens=60
 return camera

def render_previews():
 camera=setup_preview();scene=bpy.context.scene
 for hero,entry in ALL_HERO.items():
  for other,objects in ALL_HERO.items():
   for o in objects['objects']:o.hide_render=other!=hero
  # Hide independent upgrade modules in the hero base comparison.
  if hero=='bus':
   for o in entry['objects']:
    if MESH_INFO[o.name]['bone'] in ['rack','cooler','tools','winchGuard','tyres','careKit','ramp']:o.hide_render=True
  size=7.5 if hero=='bus' else 2.9;target=(0,0,1.45 if hero=='bus' else 1.12)
  camera.data.ortho_scale=size
  for view,location in [('front',(0,-8,3.0 if hero=='bus' else 2.0)),('threequarter',(6,-9,5.0 if hero=='bus' else 3.4)),('rear',(-6,8,5.0 if hero=='bus' else 3.4))]:
   camera.location=location;point_camera(camera,target);scene.render.filepath=os.path.join(OUT,f'{hero}-{view}.png');bpy.ops.render.render(write_still=True)
   print('HERO_RENDER',scene.render.filepath,flush=True)
 # Save the fully editable original scene with all object geometry and tags.
 for hero,entry in ALL_HERO.items():
  for o in entry['objects']:o.hide_render=False
 bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT,'reference-heroes-production.blend'))

def install_authoring_rigs():
 """The editable source and GLBs keep the same local pivots as the Cocos data."""
 for hero,entry in ALL_HERO.items():
  root=bpy.data.objects.new('RIG::'+hero,None);bpy.context.collection.objects.link(root);nodes={}
  for key,definition in entry['bones'].items():
   node=bpy.data.objects.new('RIG::'+hero+'::'+key,None);bpy.context.collection.objects.link(node)
   parent=definition['parent'];node.parent=nodes[parent]if parent else root
   parentpos=entry['bones'][parent]['position']if parent else(0,0,0)
   node.location=C(tuple(definition['position'][i]-parentpos[i]for i in range(3)));node.empty_display_size=.06;nodes[key]=node
  bpy.context.view_layer.update()
  for obj in entry['objects']:
   world=obj.matrix_world.copy();obj.parent=nodes[MESH_INFO[obj.name]['bone']];obj.matrix_world=world
  entry['rigRoot']=root
 bpy.context.view_layer.update()

def export_glbs():
 for hero,entry in ALL_HERO.items():
  bpy.ops.object.select_all(action='DESELECT');root=entry['rigRoot'];root.select_set(True)
  for child in root.children_recursive:child.select_set(True)
  bpy.context.view_layer.objects.active=root
  bpy.ops.export_scene.gltf(filepath=os.path.join(OUT,hero+'.glb'),export_format='GLB',use_selection=True,export_yup=True,export_apply=True,export_animations=False)
  print('HERO_GLB',hero,flush=True)

def main():
 bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
 for builder in [make_rabbit,make_monkey,make_penguin,make_ranger,make_bus]:
  builder();print('HERO_BUILT',HERO,len(ALL_HERO[HERO]['objects']),flush=True)
 export_library()
 install_authoring_rigs();export_glbs();bpy.context.preferences.filepaths.save_version=0
 if '--no-render'not in sys.argv:render_previews()
 else:bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT,'reference-heroes-production.blend'))

if __name__=='__main__':main()

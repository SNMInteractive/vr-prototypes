"""Fit Shady's cosmetics (made with Tripo) to the player ape and write 03-ape-gore-playground/assets/cosmetics.glb.

    python3 tools/blender/build_cosmetics.py HAT.glb GLASSES.glb BADGE.glb [OUT.glb]

(the source GLBs are Shady's uploads, not in the repo). Every piece ends up in the ape's head frame: origin
between the eyes (assets/ape-player.json "eyes"), glTF axes, the face looking down -z. cosmetics.js puts the
hat and glasses in the head group and the badge on the chest bone.
- DEV badge: the skull's top teeth had holes (Shady: "a little part of his tooth missing"): the faces round
  the two broken teeth go, and copies of the good front tooth (geometry and texture) take their place.
- Glasses: scaled so the lenses sit on the eyes (eye spacing 0.147 m), the frame 4.6 cm in front of the eyes
  (they grow when you talk); the arms are cut into short pieces and pushed out along their length to clear
  the head (rays against the head mesh), steadily wider toward the back, so they end on the ears.
- Top hat: scaled 0.36 across (0.31 up, so its crown covers the tuft) and seated on the crown: a ring of rays under the crown's rim finds the head, the hat
  tilts half way to that slope and leans 7 degrees to the wearer's right.
- Badge: 9.5 cm tall, on the left of the chest (a ray finds the body), facing out along the body's normal,
  moved 2.3 cm forward where the game's posed chest is.
Textures over 1024 px are scaled down; JPEG out.
"""
import bpy, bmesh, sys, math, os, numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, '..', '..', '03-ape-gore-playground', 'assets')
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
HAT, GL, BADGE_SRC = args[:3]
OUT = args[3] if len(args) > 3 else os.path.join(ASSETS, 'cosmetics.glb')
PLAYER = os.path.join(ASSETS, 'ape-player.glb')
BADGE = '/tmp/_badge_fixed.glb'

def fix_badge(src, out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    o=[o for o in bpy.data.objects if o.type=='MESH'][0]
    bm=bmesh.new(); bm.from_mesh(o.data)
    Z0,Z1=0.4768,0.5212
    def inbox(f,x0,x1):
      c=f.calc_center_median(); return x0<c.x<x1 and Z0<c.z<Z1 and c.y<-0.004
    good=[f for f in bm.faces if inbox(f,-0.0122,0.0245)]
    print('good faces',len(good))
    gx0,gx1=-0.0126,0.025
    targets=[(-0.047,-0.0126),(0.025,0.0575)]
    dead=[f for f in bm.faces if any(inbox(f,a,b) for a,b in targets)]
    print('removing',len(dead))
    # copy good tooth geometry
    ret=bmesh.ops.duplicate(bm, geom=good)
    copies=[]
    for i,(a,b) in enumerate(targets):
      r=bmesh.ops.duplicate(bm, geom=good) if i else ret
      vs=[e for e in r['geom'] if isinstance(e,bmesh.types.BMVert)]
      k=(b-a)/(gx1-gx0)
      for v in vs:
        v.co.x=a+(v.co.x-gx0)*k
        v.co.y-=0.0008   # a hair in front of what stays, no z-fight
    bmesh.ops.delete(bm, geom=dead, context='FACES')
    bm.to_mesh(o.data); o.data.update()
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_image_format='AUTO')

fix_badge(BADGE_SRC, BADGE)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=PLAYER)
dg=bpy.context.evaluated_depsgraph_get()
def bvh(name):
  o=bpy.data.objects[name].evaluated_get(dg); me=o.to_mesh(); bm=bmesh.new(); bm.from_mesh(me); bm.transform(o.matrix_world)
  t=BVHTree.FromBMesh(bm); return t
headT=bvh('SM_ApePlayer_head'); bodyT=bvh('SM_ApePlayer_body')
E=Vector((0,0.14042,0.7033277))   # eyes (blender coords; the face looks +y here, -z in glTF)
player=set(bpy.data.objects)
def imp(path,name):
  before=set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=path)
  o=[o for o in set(bpy.data.objects)-before if o.type=='MESH'][0]; o.name=name
  o.data.transform(o.matrix_world); o.matrix_world=Matrix()
  o.data.transform(Matrix.Rotation(math.pi,4,'Z'))   # front to +y, like the ape
  o.parent=None; return o
def ray_down(x,y,top=1.2):
  h=headT.ray_cast(Vector((x,y,top)),Vector((0,0,-1))); return h[0]
# ---- glasses
g=imp(GL,'COS_Glasses')
bm=bmesh.new(); bm.from_mesh(g.data)
for yy in np.arange(-0.30,0.40,0.03):   # model arms run to -y now (after the turn), front frame at +0.34..0.44
  geom=bm.verts[:]+bm.edges[:]+bm.faces[:]
  bmesh.ops.bisect_plane(bm,geom=geom,plane_co=(0,-yy,0),plane_no=(0,1,0))
bm.to_mesh(g.data); bm.free()
S=0.147/0.4579
g.data.transform(Matrix.Scale(S,4))
P=np.array([tuple(v.co) for v in g.data.vertices])
back=(P[:,1]>0.30*S)
frame_back=P[(P[:,1]>0.32*S),1].min()
lens_z=0.198*S
off=Vector((0,E.y+0.046-frame_back,E.z-lens_z))
g.data.transform(Matrix.Translation(off))
P=np.array([tuple(v.co) for v in g.data.vertices])
hinge_y=E.y+0.046-0.02*S   # front of the arms
arm=P[:,1]<hinge_y-0.004
for s in (-1,1):
  idx=np.where(arm&(P[:,0]*s>0))[0]
  ys=np.linspace(P[idx,1].max(),P[idx,1].min(),40); need=[]
  for y in ys:
    sel=idx[np.abs(P[idx,1]-y)<0.006]
    if not len(sel): need.append(need[-1] if need else 0); continue
    zc=P[sel,2].mean(); inner=np.abs(P[sel,0]).min()
    best=0
    for dz in (-0.006,0,0.006):
      h=headT.ray_cast(Vector((s*0.6,y,zc+dz)),Vector((-s,0,0)))
      if h[0] is not None: best=max(best,abs(h[0].x)+0.005-inner)
    need.append(best)
  need=np.maximum.accumulate(np.array(need))   # spreads steadily toward the back, never pinches in
  need=np.convolve(np.r_[need[:1].repeat(3),need,need[-1:].repeat(3)],np.ones(7)/7,'valid')
  for i in idx:
    k=np.interp(-P[i,1],-ys,need)
    g.data.vertices[i].co.x+=s*k
  print('glasses arm',s,'spread',need.max())
# ---- hat
h=imp(HAT,'COS_TopHat')
HP=np.array([tuple(v.co) for v in h.data.vertices])
band=HP[(HP[:,2]>0.36)&(HP[:,2]<0.52)]; rc=np.median(np.sqrt(band[:,0]**2+band[:,1]**2))
print('hat crown radius (model)',rc)
SH=0.31; SW=0.36   # wide enough that the crown covers the tuft's three spikes
h.data.transform(Matrix.Diagonal((SW,SW,SH,1)))
cx,cy=0,E.y-0.095
r=rc*SW*0.92; pts=[]
for a in np.linspace(0,2*math.pi,24,endpoint=False):
  x,y=cx+r*math.cos(a),cy+r*math.sin(a); p=ray_down(x,y)
  if p: pts.append(tuple(p))
pts=np.array(pts); A=np.c_[np.ones(len(pts)),pts[:,0],pts[:,1]]; a,b,c=np.linalg.lstsq(A,pts[:,2],rcond=None)[0]
n=Vector((-b*0.5,-c*0.5,1)).normalized()
print('hat ring heights',pts[:,2].min(),pts[:,2].max(),'normal',n)
tilt=Vector((0,0,1)).rotation_difference(n).to_matrix().to_4x4()
side=Matrix.Rotation(math.radians(-7),4,'Y')   # a jaunty lean to the wearer's right
base=Vector((cx,cy,a+b*cx+c*cy-0.012-0.14*SH))
h.data.transform(Matrix.Translation(base)@tilt@side)
# ---- badge
d=imp(BADGE,'COS_DevBadge')
SB=0.095; d.data.transform(Matrix.Scale(SB,4))
d.data.transform(Matrix.Translation((0,0,-0.5*SB)))   # centre the badge on its pivot
hit=bodyT.ray_cast(Vector((-0.10,E.y+0.6,E.z-0.25)),Vector((0,-1,0)))
loc,nrm=hit[0],hit[1]; print('badge hit',loc,nrm)
fw=nrm.normalized(); up=(Vector((0,0,1))-fw*fw.z).normalized(); rt=up.cross(fw)
R=Matrix((rt,fw,up)).transposed().to_4x4()
# in the game the chest hangs 2.3 cm further forward than in the model's rest pose (measured on the
# skinned body in the game, same slope), so the badge goes there too
GAME_CHEST_FWD = 0.023
d.data.transform(Matrix.Translation(loc+fw*(0.0055+0.002)+Vector((0,GAME_CHEST_FWD,0)))@R)
# ---- out: relative to the eyes, the game's head frame
for o in (g,h,d): o.data.transform(Matrix.Translation(-E))
for o in list(bpy.data.objects):
  if o not in (g,h,d): bpy.data.objects.remove(o)
for o in (g,h,d):
  for im in set(n.image for m in o.data.materials for n in m.node_tree.nodes if n.type=='TEX_IMAGE'):
    if im.size[0]>1024: im.scale(1024,1024)
bpy.ops.export_scene.gltf(filepath=OUT,export_format='GLB',export_image_format='JPEG',export_jpeg_quality=85)

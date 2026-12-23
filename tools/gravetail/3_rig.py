# Part of tools/gravetail (see README.md): run with blender -b -P or the bpy module.
import os
WORK=os.environ.get('WORK','/tmp/gravetail')
# rig, weights, bake, export
import bpy,numpy as np,math,sys
from mathutils import Vector
from PIL import Image,ImageFilter
bpy.ops.wm.open_mainfile(filepath=WORK+'/low.blend')
sc=bpy.context.scene
low=bpy.data.objects['low'];src=[o for o in bpy.data.objects if o.type=='MESH' and o!=low][0]
low.vertex_groups.clear();low.data.materials.clear()
def verts():
  a=np.empty(len(low.data.vertices)*3);low.data.vertices.foreach_get('co',a);return a.reshape(-1,3)
J={}
def bone(n,h,t,p):J[n]=(Vector(h),Vector(t),p)
bone('BoneRoot',(0,.1,.30),(0,.1,.36),None)
bone('Waist',(0,.1,.36),(0,.08,.45),'BoneRoot')
bone('Spine01',(0,.08,.45),(0,.06,.55),'Waist')
bone('Spine02',(0,.06,.55),(0,.02,.66),'Spine01')
bone('Head',(0,-.02,.665),(0,-.1,.78),'Spine02')
bone('Jaw',(0,-.115,.605),(0,-.22,.52),'Head')
A={'L':dict(sh=(.145,.02,.625),el=(.275,.075,.455),wr=(.374,.012,.262),
  Thumb=[(.335,-.018,.222),(.318,-.028,.185),(.314,-.027,.160),(.319,-.024,.136)],
  Index=[(.398,-.050,.145),(.390,-.050,.112),(.374,-.041,.082),(.357,-.033,.058)],
  Mid=[(.437,-.026,.140),(.433,-.021,.106),(.426,-.006,.073),(.410,.013,.036)],
  Ring=[(.462,.010,.145),(.464,.012,.112),(.457,.028,.082),(.447,.045,.052)],
  Pinky=[(.474,.050,.150),(.475,.063,.118),(.468,.074,.098),(.458,.085,.075)]),
 'R':dict(sh=(-.145,.02,.625),el=(-.275,.08,.460),wr=(-.374,.004,.268),
  Thumb=[(-.328,-.006,.215),(-.314,-.010,.180),(-.313,-.008,.158),(-.316,-.007,.135)],
  Index=[(-.430,-.055,.130),(-.424,-.052,.098),(-.412,-.045,.070),(-.396,-.040,.045)],
  Mid=[(-.448,-.022,.130),(-.447,-.014,.096),(-.436,-.006,.066),(-.408,.000,.037)],
  Ring=[(-.466,.014,.135),(-.456,.016,.096),(-.442,.020,.066),(-.424,.024,.036)],
  Pinky=[(-.440,.056,.130),(-.428,.057,.100),(-.410,.053,.074),(-.386,.050,.048)])}
for s,a in A.items():
  k=1 if s=='L' else -1
  bone(f'{s}_Clavicle',(.04*k,.03,.65),a['sh'],'Spine02');bone(f'{s}_Upperarm',a['sh'],a['el'],f'{s}_Clavicle');bone(f'{s}_Forearm',a['el'],a['wr'],f'{s}_Upperarm')
  bone(f'{s}_Hand',a['wr'],Vector(a['wr']).lerp(Vector(a['Mid'][0]),.75),f'{s}_Forearm')
  for f in ('Thumb','Index','Mid','Ring','Pinky'):
    p=f'{s}_Hand'
    for i in range(3):bone(f'{s}_{f}{i+1}',a[f][i],a[f][i+1],p);p=f'{s}_{f}{i+1}'
T=[(.030,.135,.325),(.079,.200,.287),(.140,.212,.250),(.178,.219,.205),(.184,.224,.140),(.155,.231,.062),(.089,.226,.030),(.020,.220,.036),(-.035,.220,.080),(-.060,.214,.150),(-.050,.207,.215)]
p='BoneRoot'
for i in range(10):bone(f'Tail{i+1}',T[i],T[i+1],p);p=f'Tail{i+1}'
arm=bpy.data.objects.new('Armature',bpy.data.armatures.new('Gravetail'));sc.collection.objects.link(arm)
for o in bpy.data.objects:o.select_set(False)
bpy.context.view_layer.objects.active=arm;arm.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
for n,(h,t,p) in J.items():
  b=arm.data.edit_bones.new(n);b.head=h;b.tail=t
  if p:b.parent=arm.data.edit_bones[p]
bpy.ops.object.mode_set(mode='OBJECT')
low.select_set(True);bpy.context.view_layer.objects.active=arm
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
co=verts();names=[g.name for g in low.vertex_groups];ix={n:i for i,n in enumerate(names)}
W=np.zeros((len(co),len(names)))
for v in low.data.vertices:
  for g in v.groups:W[v.index,g.group]=g.weight
print('heat: unweighted',(W.sum(1)<.01).sum(),'of',len(co))
H=[Vector(J[n][0]) for n in names]
def segd(n):
  h,t=np.array(J[n][0]),np.array(J[n][1]);d=t-h;u=np.clip(((co-h)@d)/(d@d),0,1);return np.linalg.norm(co-h-u[:,None]*d,axis=1)
D=np.stack([segd(n) for n in names],1)
bad=W.sum(1)<.01
Wn=1/np.maximum(D,1e-3)**4;Wn/=Wn.sum(1,keepdims=True);W[bad]=Wn[bad]
# who may move what
tail=np.array([n.startswith('Tail') for n in names]);handb={s:np.array([n.startswith(s+'_') and any(n[2:].startswith(f) for f in('Hand','Thumb','Index','Mid','Ring','Pinky')) for n in names]) for s in 'LR'}
istail=(co[:,1]>.12)&(co[:,2]<.335)&(np.abs(co[:,0])<.24)
root=np.array([n in('BoneRoot','Waist') for n in names])
W[np.ix_(istail,~(tail|root))]=0;W[np.ix_(~istail,tail)]=0
for s,k in(('L',1),('R',-1)):
  side=co[:,0]*k>0; inhand=(co[:,2]<.30)&(co[:,0]*k>.27)&~istail
  W[np.ix_(~inhand,handb[s])]=0
  low_=inhand&(co[:,2]<.235);ok=handb[s].copy();W[np.ix_(low_,~ok)]=0
  other=np.array([n.startswith(('R_','L_')[k<0 and 1 or 0]) for n in names]) # other side
W[np.ix_(co[:,0]>.03,[n.startswith('R_') for n in names])]=0;W[np.ix_(co[:,0]<-.03,[n.startswith('L_') for n in names])]=0
bad=W.sum(1)<1e-4
if bad.any():
  ok=np.ones_like(W);
  Wq=Wn.copy();Wq[np.ix_(istail,~(tail|root))]=0;Wq[np.ix_(~istail,tail)]=0;W[bad]=Wq[bad]
W/=W.sum(1,keepdims=True)
# the head: rigid in front of the neck; the jaw below the teeth
def ss(x,a,b):t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
x,y,z=co.T
# front of a plane through the neck, tilted
f=ss(-(y)-.45*(.66-z)*0+ (z-.66)*.55, .045,.105)*(np.abs(x)<.135)*(z>.455)
throat=ss(z-(.50+(-.10-y)*0),-.03,.02)
front=ss(-y,.125,.155)            # the skull and its drips hang clear of the chest
hw=np.maximum(f*ss(z,.60,.66),front*(np.abs(x)<.13)*(z>.44))
bpy.context.view_layer.update()
hi=ix['Head'];ji=ix['Jaw']
W*=(1-hw)[:,None];W[:,hi]+=hw
jaw=ss(-y,.13,.18)*ss(.550+.26*(y+.24)-z,0,.012)*(np.abs(x)<.12)
W[:,ji]=0;mv=W[:,hi]*jaw;W[:,hi]-=mv;W[:,ji]=mv
# smooth over the mesh (not the face), then keep 4
import scipy.sparse as sp
ed=np.array([e.vertices[:] for e in low.data.edges]);n=len(co)
S=sp.csr_matrix((np.ones(2*len(ed)),(np.r_[ed[:,0],ed[:,1]],np.r_[ed[:,1],ed[:,0]])),(n,n));S=sp.diags(1/np.maximum(1,np.asarray(S.sum(1)).ravel()))@S
free=(1-np.clip(front*(z>.44)*(np.abs(x)<.13),0,1))[:,None]
for _ in range(4):W=W+(S@W-W)*.5*free
o=np.argsort(-W,1);m=np.zeros_like(W,bool);np.put_along_axis(m,o[:,:4],True,1);W*=m;W/=W.sum(1,keepdims=True)
for g in low.vertex_groups:g.remove(list(range(n)))
for j,nm in enumerate(names):
  g=low.vertex_groups[nm]
  for i in np.nonzero(W[:,j]>.004)[0]:g.add([int(i)],float(W[i,j]),'REPLACE')
# smaller hands: about the wrist, easing in over the wrist
for s,a in A.items():
  w=np.array(a['wr']);k=W[:,handb[s]].sum(1)[:,None];co=co+(w+(co-w)*.8-co)*k
  A[s]['scale']=.8
low.data.vertices.foreach_set('co',co.ravel());low.data.update()
bpy.ops.object.select_all(action='DESELECT');arm.select_set(True);bpy.context.view_layer.objects.active=arm;bpy.ops.object.mode_set(mode='EDIT')
for s,a in A.items():
  w=Vector(a['wr'])
  for f in ('Thumb','Index','Mid','Ring','Pinky'):
    for i in range(3):
      b=arm.data.edit_bones[f'{s}_{f}{i+1}'];b.head=w+(J[b.name][0]-w)*.8;b.tail=w+(J[b.name][1]-w)*.8
bpy.ops.object.mode_set(mode='OBJECT')
np.savez(WORK+'/w.npz',W=W,names=names)
for p in low.data.polygons:p.use_smooth=True
bpy.ops.wm.save_as_mainfile(filepath=WORK+'/rig.blend')

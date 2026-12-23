# Part of tools/gravetail (see README.md): run with blender -b -P or the bpy module.
import os
WORK=os.environ.get('WORK','/tmp/gravetail')
import bpy,bmesh,numpy as np,pickle
import scipy.sparse as sp
from scipy.sparse.csgraph import dijkstra,connected_components
bpy.ops.wm.open_mainfile(filepath=WORK+'/mid.blend')
src=[o for o in bpy.data.objects if o.type=='MESH'][0]
low=src.copy();low.data=src.data.copy();low.name='low';bpy.context.scene.collection.objects.link(low)
for o in bpy.data.objects:o.select_set(o==low)
bpy.context.view_layer.objects.active=low
low.data.remesh_voxel_size=.0022;low.data.remesh_voxel_adaptivity=0;low.data.use_remesh_preserve_volume=True
bpy.ops.object.voxel_remesh()
print('remesh',len(low.data.polygons))
# keep big components
bm=bmesh.new();bm.from_mesh(low.data)
seen=set();comps=[]
for v in bm.verts:
  if v in seen: continue
  st=[v];seen.add(v);c=[]
  while st:
    a=st.pop();c.append(a)
    for e in a.link_edges:
      b=e.other_vert(a)
      if b not in seen: seen.add(b);st.append(b)
  comps.append(c)
comps.sort(key=len)
for c in comps[:-1]: print('drop' if len(c)<400 else 'keep',len(c),[round(x,3) for x in c[0].co])
bmesh.ops.delete(bm,geom=[v for c in comps[:-1] if len(c)<400 for v in c],context='VERTS')
for _ in range(3): bmesh.ops.smooth_vert(bm,verts=[v for v in bm.verts if not (v.co.y<-.1 and v.co.z>.5)],factor=.5,use_axis_x=True,use_axis_y=True,use_axis_z=True)
bm.to_mesh(low.data);bm.free()
# decimate, more for the face and the hands
co=None
def region(co):
  face=(co[:,1]<-.1)&(co[:,2]>.47)&(np.abs(co[:,0])<.13);hand=(co[:,2]<.3)&(np.abs(co[:,0])>.3);return face,hand
def reduce(which,tris):
  co=np.empty(len(low.data.vertices)*3);low.data.vertices.foreach_get('co',co);co=co.reshape(-1,3)
  f,h=region(co);m={'f':f,'h':h,'b':~f&~h}[which]
  sel=np.zeros(len(co),bool);sel[m]=1
  for a in ('vertices','edges','polygons'):getattr(low.data,a).foreach_set('select',np.zeros(len(getattr(low.data,a)),bool))
  ps=[all(sel[v] for v in p.vertices) for p in low.data.polygons];low.data.polygons.foreach_set('select',ps)
  n=sum(len(p.vertices)-2 for p,k in zip(low.data.polygons,ps) if k)
  bpy.context.tool_settings.mesh_select_mode=(False,False,True)
  bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.decimate(ratio=tris/n);bpy.ops.object.mode_set(mode='OBJECT');print(which,n,'->',tris)
reduce('b',3600);reduce('h',2700);reduce('f',3700)
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.quads_convert_to_tris();bpy.ops.object.mode_set(mode='OBJECT')
low.data.validate();print('low tris',len(low.data.polygons), 'verts',len(low.data.vertices))
co=np.empty(len(low.data.vertices)*3);low.data.vertices.foreach_get('co',co);co=co.reshape(-1,3)
tri=sum(len(p.vertices)-2 for p in low.data.polygons)
face=(co[:,1]<-.1)&(co[:,2]>.47)&(np.abs(co[:,0])<.13);hand=(co[:,2]<.3)&(np.abs(co[:,0])>.3)
print('tris',tri,'face v',face.sum(),'hands v',hand.sum())
bpy.ops.wm.save_as_mainfile(filepath=WORK+'/low.blend')
ed=np.empty(len(low.data.edges)*2,int);low.data.edges.foreach_get('vertices',ed);ed=ed.reshape(-1,2)
W=np.linalg.norm(co[ed[:,0]]-co[ed[:,1]],axis=1);A=sp.csr_matrix((np.r_[W,W],(np.r_[ed[:,0],ed[:,1]],np.r_[ed[:,1],ed[:,0]])),(len(co),)*2)
k,l=connected_components(A);print('comps',np.bincount(l))
def geo(p): return dijkstra(A,indices=int(np.argmin(np.linalg.norm(co-np.array(p),axis=1))))
def branches(d,mask,step):
  out=[];dm=d[mask&np.isfinite(d)].max()
  for lo in np.arange(d[mask].min(),dm,step):
    s=np.nonzero(mask&(d>=lo)&(d<lo+step*1.3))[0]
    if not len(s):continue
    k2,l2=connected_components(A[s][:,s])
    out.append((round(lo,3),[(co[s[l2==i]].mean(0).round(3).tolist(),int((l2==i).sum())) for i in range(k2) if (l2==i).sum()>2]))
  return out
for s in (1,-1):
  d=geo((s*.147,.0,.66));mask=(co[:,0]*s>.17)
  if s==1: mask&=~((co[:,1]>.15)&(co[:,2]<.35))
  if s==1: mask&=~((co[:,1]>.12)&(co[:,2]<.35)&(co[:,0]<.26))
  print('ARM',s)
  for b in branches(d,mask,.02): print(b)
d=geo((.03,.12,.34));mask=(co[:,1]>.1)&(co[:,2]<.34)&(np.abs(co[:,0])<.26)
print('TAIL')
for b in branches(d,mask,.04): print(b)

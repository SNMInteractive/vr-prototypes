# Part of tools/gravetail (see README.md): run with blender -b -P or the bpy module.
import os
WORK=os.environ.get('WORK','/tmp/gravetail')
import bpy,numpy as np,math
from PIL import Image,ImageFilter
bpy.ops.wm.open_mainfile(filepath=WORK+'/rig.blend')
sc=bpy.context.scene;arm=bpy.data.objects['Armature'];low=bpy.data.objects['low'];src=[o for o in bpy.data.objects if o.type=='MESH' and o!=low][0]
# the hands were made smaller after the bones: bake from the unscaled shape (low.blend has the same vertices)
with bpy.data.libraries.load(WORK+'/low.blend') as (a,b):b.objects=['low']
rest=b.objects[0];n=len(low.data.vertices);co=np.empty(n*3);rest.data.vertices.foreach_get('co',co);fin=np.empty(n*3);low.data.vertices.foreach_get('co',fin)
low.data.vertices.foreach_set('co',co);C=co.reshape(-1,3);low.data.update()
low.modifiers.clear()
for o in bpy.data.objects:o.select_set(False)
bpy.context.view_layer.objects.active=low;low.select_set(True)
face=(C[:,1]<-.1)&(C[:,2]>.47)&(np.abs(C[:,0])<.13);hand=(C[:,2]<.3)&(np.abs(C[:,0])>.28);tail=(C[:,1]>.12)&(C[:,2]<.33)&(np.abs(C[:,0])<.24)

import scipy.sparse as sp;from scipy.sparse.csgraph import connected_components
import bmesh
bm=bmesh.new();bm.from_mesh(low.data);bm.faces.ensure_lookup_table();bm.normal_update()
P=np.array([(e.link_faces[0].index,e.link_faces[1].index,e.index) for e in bm.edges if len(e.link_faces)==2]);nf=len(bm.faces)
Nn=np.array([f.normal[:] for f in bm.faces]);ar=np.array([f.calc_area() for f in bm.faces]);el=np.array([e.calc_length() for e in bm.edges])
S=sp.csr_matrix((np.ones(2*len(P)),(np.r_[P[:,0],P[:,1]],np.r_[P[:,1],P[:,0]])),(nf,nf))
q=Nn*ar[:,None]
for _ in range(14):q=q*.5+(S@q)/3*.5
q/=np.linalg.norm(q,axis=1,keepdims=True)+1e-9
ax=np.array([(0,-1,0),(0,1,0),(1,0,0),(-1,0,0),(0,0,1),(0,0,-1)],float);ax[4:]*=.8
lab=np.argmax(q@ax.T,1)
for it in range(60):
  same=lab[P[:,0]]==lab[P[:,1]];k,c=connected_components(sp.coo_matrix((np.ones(same.sum()),(P[same,0],P[same,1])),(nf,nf)),directed=False)
  sz=np.bincount(c);ca=np.bincount(c,ar);order=np.argsort(sz);small=order[0]
  if sz[small]>=45:break
  todo=[i for i in order if sz[i]<45][:max(1,len([i for i in order if sz[i]<45])//2)]
  lab=c.copy()
  ca_,cb=c[P[:,0]],c[P[:,1]]
  for i in todo:
    m=(ca_==i)^(cb==i)
    if not m.any():continue
    oth=np.where(ca_[m]==i,cb[m],ca_[m]);w=np.bincount(oth,el[P[m,2]]);lab[c==i]=np.argmax(w) if w.max()>0 else i
same=lab[P[:,0]]==lab[P[:,1]];k,c=connected_components(sp.coo_matrix((np.ones(same.sum()),(P[same,0],P[same,1])),(nf,nf)),directed=False);print('charts',k)
bm.edges.ensure_lookup_table()
for (x,y,e) in P:bm.edges[e].seam=bool(c[x]!=c[y])
bm.to_mesh(low.data);bm.free()
if not low.data.uv_layers:low.data.uv_layers.new(name='UVMap')
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.unwrap(method='ANGLE_BASED',margin=0,fill_holes=True);bpy.ops.uv.average_islands_scale();bpy.ops.object.mode_set(mode='OBJECT')
# islands: scale by how much of the island is face
uv=low.data.uv_layers.active.data;L=len(uv);U=np.empty(L*2);uv.foreach_get('uv',U);U=U.reshape(-1,2)
vi=np.empty(L,int);low.data.loops.foreach_get('vertex_index',vi)
key=np.unique(np.c_[vi,np.round(U*1e5)],axis=0,return_inverse=True)[1].ravel();F=np.arange(L)//3
import scipy.sparse as sp;from scipy.sparse.csgraph import connected_components
k,l=connected_components(sp.coo_matrix((np.ones(L),(F,key+F.max()+1)),(F.max()+1+key.max()+1,)*2),directed=False);isl=l[F]
fr=np.bincount(isl,face[vi],k)/np.maximum(1,np.bincount(isl,minlength=k));sc_=np.where(fr>.5,1.9,1.)
c=np.stack([np.bincount(isl,U[:,i],k)/np.maximum(1,np.bincount(isl,minlength=k)) for i in(0,1)],1)
U=(U-c[isl])*sc_[isl][:,None]+c[isl];uv.foreach_set('uv',U.ravel());print('islands',len(np.unique(isl)))
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.uv.pack_islands(margin=.004,rotate=True);bpy.ops.object.mode_set(mode='OBJECT')
ca=low.data.color_attributes.new('mask','FLOAT_COLOR','POINT');m=np.c_[face,hand,tail,np.ones(n)].astype('f4');ca.data.foreach_set('color',m.ravel())
N=1024
mat=bpy.data.materials.new('MAT_Gravetail');mat.use_nodes=True;nt=mat.node_tree;low.data.materials.append(mat)
tex=nt.nodes.new('ShaderNodeTexImage');nt.nodes.active=tex
sc.render.engine='CYCLES';sc.cycles.samples=1;sc.render.bake.margin=10
def bake(name,typ,sa=True,samples=1,**k):
  im=bpy.data.images.new(name,N,N,alpha=False,float_buffer=False,is_data=typ!='DIFFUSE');tex.image=im;nt.nodes.active=tex
  sc.cycles.samples=samples
  bpy.ops.object.select_all(action='DESELECT')
  if sa:src.select_set(True)
  low.select_set(True);bpy.context.view_layer.objects.active=low
  bpy.ops.object.bake(type=typ,use_selected_to_active=sa,cage_extrusion=.006,max_ray_distance=.014,margin=10,**k)
  a=np.empty(N*N*4,'f4');im.pixels.foreach_get(a);a=a.reshape(N,N,4)[::-1,:,:3];Image.fromarray((a*255+.5).clip(0,255).astype('u1')).save(WORK+f'/b_{name}.png')
sm=src.data.materials[0];src.hide_render=False
bs=sm.node_tree.nodes['Principled BSDF'];
for ln in list(bs.inputs['Metallic'].links):sm.node_tree.links.remove(ln)
bs.inputs['Metallic'].default_value=0
bake('color','DIFFUSE',pass_filter={'COLOR'});bake('normal','NORMAL',samples=4);bake('rough','ROUGHNESS')
src.hide_render=True;bake('ao','AO',False,48)
at=nt.nodes.new('ShaderNodeAttribute');at.attribute_name='mask';em=nt.nodes.new('ShaderNodeEmission');nt.links.new(at.outputs['Color'],em.inputs[0]);out=[q for q in nt.nodes if q.type=='OUTPUT_MATERIAL'][0];old=out.inputs[0].links[0].from_socket;nt.links.new(em.outputs[0],out.inputs[0])
bake('mask','EMIT',False);nt.links.new(old,out.inputs[0])
low.data.vertices.foreach_set('co',fin);low.data.update()
bpy.data.objects.remove(rest)
low.data.color_attributes.remove(low.data.color_attributes['mask'])
md=low.modifiers.new('Armature','ARMATURE');md.object=arm
bpy.ops.wm.save_as_mainfile(filepath=WORK+'/baked.blend')

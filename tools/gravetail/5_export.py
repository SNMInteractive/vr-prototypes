# Part of tools/gravetail (see README.md): run with blender -b -P or the bpy module.
import os
WORK=os.environ.get('WORK','/tmp/gravetail')
import bpy,numpy as np
from PIL import Image,ImageFilter
import scipy.ndimage as nd
L=lambda n:np.asarray(Image.open(WORK+f'/b_{n}.png').convert('RGB')).astype('f4')/255
col,nrm,rgh,ao,mask=(L(n) for n in('color','normal','rough','ao','mask'))
face=mask[...,0:1];wet=np.clip(mask[...,1:2]+mask[...,2:3],0,1);A=ao[...,:1]
den=np.stack([nd.gaussian_filter(nd.median_filter(col[...,i],7),1.0) for i in range(3)],-1)   # the generator's speckle, off the skin
bone=(col.mean(-1,keepdims=True)>.33)*1.;bone=nd.gaussian_filter(bone[...,0],2)[...,None]
keep=np.clip(face*bone*1.6,0,1);c=den*(1-keep)+(col*.6+np.stack([nd.median_filter(col[...,i],3) for i in range(3)],-1)*.4)*keep
rng=np.random.default_rng(7);noise=sum(nd.zoom(rng.random((s,s)),1024/s,order=1)[:1024,:1024]*w for s,w in((16,.5),(48,.3),(140,.2)))[...,None]
lum=c.mean(-1,keepdims=True);red=np.clip((c[...,0:1]-c[...,2:3])*6,0,1)*(1-keep)
skin=(1-keep)*(1-red)
cc=c*1.28*(.72+.5*noise)                                             # blotchy, a little brighter: it has to read in a dark map
grey=cc.mean(-1,keepdims=True)*np.array([1.03,.98,1.0]);cc=cc*(1-.6*skin)+grey*.6*skin   # ashen, not blue
cc=cc*(1-skin)+skin*(cc*np.array([1.06,1.0,1.02])+(1-A)*np.array([.10,.0,.02]))   # raw red in its creases
cc=cc*(1-red*(1-keep))+red*(1-keep)*(c*np.array([1.7,1.0,1.0])*(.7+.6*noise)+np.array([.03,.0,.0]))
cc=cc*(1-keep)+keep*np.clip((c-.03)*1.08,0,1)*np.array([1.0,.965,.88])
cc*=.35+.65*A**.9
r=nd.median_filter(rgh[...,1],5)[...,None];r=.62*skin+.5*keep+(1-skin-keep).clip(0,1)*.26;r=nd.gaussian_filter((r+(noise-.5)*.25)[...,0],1.2)
Image.fromarray((cc.clip(0,1)*255).astype('u1')).save(WORK+'/t_color.png')
n=nrm*2-1;n[...,:2]=nd.gaussian_filter(n[...,:2],(.7,.7,0))*(1-.45*skin);n/=np.linalg.norm(n,axis=-1,keepdims=True)+1e-6
Image.fromarray(((n*.5+.5).clip(0,1)*255).astype('u1')).save(WORK+'/t_normal.png')
Image.fromarray((np.stack([np.ones_like(r),r,np.zeros_like(r)],-1).clip(0,1)*255).astype('u1')).resize((512,512),Image.LANCZOS).save(WORK+'/t_orm.png')
bpy.ops.wm.open_mainfile(filepath=WORK+'/baked.blend')
low=bpy.data.objects['low'];low.name='Gravetail';mat=low.data.materials[0];nt=mat.node_tree
for q in list(nt.nodes):
  if q.type in('TEX_IMAGE','ATTRIBUTE','EMISSION'):nt.nodes.remove(q)
bs=nt.nodes['Principled BSDF']
def im(p,d):
  t=nt.nodes.new('ShaderNodeTexImage');t.image=bpy.data.images.load(p);t.image.colorspace_settings.name='Non-Color' if d else 'sRGB';return t
nt.links.new(im(WORK+'/t_color.png',0).outputs[0],bs.inputs['Base Color'])
nm=nt.nodes.new('ShaderNodeNormalMap');nt.links.new(im(WORK+'/t_normal.png',1).outputs[0],nm.inputs['Color']);nt.links.new(nm.outputs[0],bs.inputs['Normal'])
sp=nt.nodes.new('ShaderNodeSeparateColor');nt.links.new(im(WORK+'/t_orm.png',1).outputs[0],sp.inputs[0]);nt.links.new(sp.outputs['Green'],bs.inputs['Roughness']);nt.links.new(sp.outputs['Blue'],bs.inputs['Metallic'])
for o in bpy.data.objects:
  if o.type=='MESH' and o!=low:bpy.data.objects.remove(o)
bpy.ops.wm.save_as_mainfile(filepath=WORK+'/rig.blend.final')
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=WORK+'/gravetail.glb',export_format='GLB',use_selection=True,export_yup=True,export_skins=True,export_animations=False,export_image_format='JPEG',export_image_quality=88,export_tangents=False,export_def_bones=False)

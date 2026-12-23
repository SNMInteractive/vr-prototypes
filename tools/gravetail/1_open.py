# Part of tools/gravetail (see README.md): run with blender -b -P or the bpy module.
import os
WORK=os.environ.get('WORK','/tmp/gravetail')
RAW=os.environ['RAW']   # Shady's model as Tripo exported it
import bpy,sys,math
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=RAW)
o=[x for x in bpy.data.objects if x.type=='MESH'][0]
print(len(o.data.polygons),o.dimensions)
bpy.context.view_layer.objects.active=o;o.select_set(True)
m=o.modifiers.new('d','DECIMATE');m.ratio=300000/len(o.data.polygons)
bpy.ops.object.modifier_apply(modifier='d')
for im in bpy.data.images: print(im.name,im.size[:])
bpy.ops.wm.save_as_mainfile(filepath=WORK+'/mid.blend')
s=bpy.context.scene
s.render.engine='CYCLES';s.cycles.samples=12;s.cycles.use_denoising=True;s.render.resolution_x=600;s.render.resolution_y=800
w=bpy.data.worlds.new('w');s.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.6,.6,.65,1);w.node_tree.nodes['Background'].inputs[1].default_value=1.0
l=bpy.data.lights.new('l','SUN');l.energy=3;lo=bpy.data.objects.new('l',l);s.collection.objects.link(lo);lo.rotation_euler=(.8,.2,.4)
c=bpy.data.cameras.new('c');c.type='ORTHO';c.ortho_scale=1.15;co=bpy.data.objects.new('c',c);s.collection.objects.link(co);s.camera=co
for n,a in (('front',0),('q',45),('side',90),('back',180)):
  r=math.radians(a);co.location=(3*math.sin(r),-3*math.cos(r),.4);co.rotation_euler=(math.pi/2,0,r)
  s.render.filepath=WORK+f'/raw_{n}.png';bpy.ops.render.render(write_still=True)

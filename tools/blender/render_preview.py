"""Preview render of the ape assets with their cartoon colours (Cycles, CPU).

    python3 tools/blender/render_preview.py dummy|player OUT_PREFIX [fur_hex]

Imports ape-dummy.glb or ape-player.glb, shades the body from its 'Col' vertex colour the way the game
does (fur, skin and mouth patches from the green and blue signed distances, red = ambient occlusion)
and renders a front and a three-quarter view to OUT_PREFIX-front.png and OUT_PREFIX-34.png.
"""
import bpy, sys, os, math
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, '..', '..', '03-ape-gore-playground', 'assets')
kind = sys.argv[1] if len(sys.argv) > 1 else 'dummy'
out = sys.argv[2] if len(sys.argv) > 2 else '/tmp/ape-preview'
fur_hex = sys.argv[3] if len(sys.argv) > 3 else '4f6fa8'

def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1,)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.abspath(os.path.join(ASSETS, f'ape-{kind}.glb')))
meshes = [o for o in bpy.data.objects if o.type == 'MESH']

m = bpy.data.materials.get('MAT_Ape_Body')
if m:
    nt = m.node_tree; nt.nodes.clear()
    attr_name = next((o.data.color_attributes[0].name for o in meshes if len(o.data.color_attributes)), 'Col')
    A = nt.nodes.new('ShaderNodeAttribute'); A.attribute_name = attr_name
    S = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(A.outputs['Color'], S.inputs[0])
    def step(sock):
        mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 0.47; mr.inputs['From Max'].default_value = 0.53
        nt.links.new(sock, mr.inputs['Value']); return mr.outputs['Result']
    def mix(a, b, f):
        mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'
        if isinstance(a, tuple): mx.inputs[6].default_value = a
        else: nt.links.new(a, mx.inputs[6])
        mx.inputs[7].default_value = b
        nt.links.new(f, mx.inputs['Factor']); return mx.outputs[2]
    c = mix(srgb(fur_hex), srgb('e9b98c'), step(S.outputs[1]))
    c = mix(c, srgb('4a0c10'), step(S.outputs[2]))
    ao = nt.nodes.new('ShaderNodeMix'); ao.data_type = 'RGBA'; ao.blend_type = 'MULTIPLY'; ao.inputs['Factor'].default_value = 1
    nt.links.new(c, ao.inputs[6]); nt.links.new(S.outputs[0], ao.inputs[7])
    B = nt.nodes.new('ShaderNodeBsdfPrincipled'); B.inputs['Roughness'].default_value = 0.75
    nt.links.new(ao.outputs[2], B.inputs['Base Color'])
    O = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(B.outputs[0], O.inputs[0])

sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 24
try: sc.cycles.use_denoising = True
except Exception: pass
sc.render.resolution_x = sc.render.resolution_y = 720
sc.view_settings.view_transform = 'Standard'
w = bpy.data.worlds.new('W'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (0.32, 0.34, 0.38, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.9
def light(name, loc, power, size=1.5):
    L = bpy.data.lights.new(name, 'AREA'); L.energy = power; L.size = size
    o = bpy.data.objects.new(name, L); o.location = loc; sc.collection.objects.link(o)
    o.rotation_euler = (Vector((0, 0, 0.6)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
light('key', (1.6, 2.4, 2.4), 170); light('fill', (-2.2, 1.6, 1.2), 60); light('rim', (0.5, -2.5, 2.0), 110)
lo = Vector([min((o.matrix_world @ Vector(v))[i] for o in meshes for v in o.bound_box) for i in range(3)])
hi = Vector([max((o.matrix_world @ Vector(v))[i] for o in meshes for v in o.bound_box) for i in range(3)])
ctr = (lo + hi) / 2; size = max(hi - lo)
cd = bpy.data.cameras.new('C'); cd.lens = 50
cam = bpy.data.objects.new('C', cd); sc.collection.objects.link(cam); sc.camera = cam
views = {'front': (0, 1, 0.12), '34': (0.75, 0.85, 0.22)}
if len(sys.argv) > 4 and sys.argv[4] == 'head':   # close-up on the head
    ctr = Vector((0, 0.05, hi.z - 0.2)); size = 0.42
elif len(sys.argv) > 4:   # close-up at x,y,z
    ctr = Vector([float(v) for v in sys.argv[4].split(',')]); size = 0.2
for name, d in views.items():
    d = Vector(d).normalized()
    cam.location = ctr + d * size * 2.25
    cam.rotation_euler = (ctr - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = f'{out}-{name}.png'
    bpy.ops.render.render(write_still=True)
    print('wrote', sc.render.filepath, flush=True)

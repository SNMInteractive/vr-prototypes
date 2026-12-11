"""Cycles preview of the ape dummy cut open, with its organs: python tools/blender/render_insides.py [samples] (writes /tmp/ape-insides-*.png)"""
import bpy, json, math, sys, os
from mathutils import Vector, geometry
from shapely.geometry import Polygon
A = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '03-ape-gore-playground', 'assets') + os.sep
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=A + 'ape-dummy.glb')
bpy.ops.import_scene.gltf(filepath=A + 'ape-organs.glb')
for ob in list(bpy.data.objects):
    if ob.name.endswith('_R') or '_R.' in ob.name:
        bpy.data.objects.remove(ob, do_unlink=True)
G = lambda p: Vector((p[0], -p[2], p[1]))   # glTF y-up -> Blender z-up

def mat(name, col, rough=0.5, sss=0.0, coat=0.0, bump=0.0, noise=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Subsurface Weight'].default_value = sss
    b.inputs['Subsurface Radius'].default_value = (0.02, 0.005, 0.003)
    b.inputs['Subsurface Scale'].default_value = 0.2
    b.inputs['Coat Weight'].default_value = coat
    if bump or noise:
        tc = nt.nodes.new('ShaderNodeTexCoord'); nz = nt.nodes.new('ShaderNodeTexNoise')
        nz.inputs['Scale'].default_value = 90 if noise is None else noise[2]
        nz.inputs['Detail'].default_value = 8
        nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
        if bump:
            bm = nt.nodes.new('ShaderNodeBump'); bm.inputs['Strength'].default_value = bump; bm.inputs['Distance'].default_value = 0.002
            nt.links.new(nz.outputs['Fac'], bm.inputs['Height']); nt.links.new(bm.outputs['Normal'], b.inputs['Normal'])
        if noise:
            cr = nt.nodes.new('ShaderNodeValToRGB')
            cr.color_ramp.elements[0].color = (*noise[0], 1); cr.color_ramp.elements[1].color = (*noise[1], 1)
            cr.color_ramp.elements[0].position = 0.35; cr.color_ramp.elements[1].position = 0.65
            nt.links.new(nz.outputs['Fac'], cr.inputs['Fac']); nt.links.new(cr.outputs['Color'], b.inputs['Base Color'])
    return m
srgb = lambda h: tuple(((h >> s & 255) / 255) ** 2.2 for s in (16, 8, 0))
MATS = {
 'MAT_Ape_Fur': mat('fur', srgb(0x7a4b33), 0.85, bump=0.6),
 'MAT_Ape_Body': mat('body', srgb(0x8a5232), 0.85, bump=0.6),   # one coat colour here; render_preview.py shows the skin patches
 'MAT_Ape_FurDark': mat('furd', srgb(0x55331f), 0.85, bump=0.6),
 'MAT_Ape_Skin': mat('skin', srgb(0xc99870), 0.55, sss=0.15),
 'MAT_Ape_Mouth': mat('mouth', srgb(0x3a0608), 0.4),
 'Heart': mat('heart', srgb(0x8c1a22), 0.3, 0.3, 0.6, 0.2, ((0.25, 0.01, 0.02), (0.45, 0.04, 0.05), 40)),
 'Lung': mat('lung', srgb(0xd27a88), 0.35, 0.4, 0.5, 0.3, ((0.55, 0.18, 0.22), (0.7, 0.32, 0.36), 60)),
 'Liver': mat('liver', srgb(0x5a1a12), 0.25, 0.2, 0.7, 0.1),
 'Gall': mat('gall', srgb(0x3d6b2a), 0.25, 0.2, 0.7),
 'Stomach': mat('stomach', srgb(0xd08a7e), 0.3, 0.3, 0.6, 0.2),
 'Spleen': mat('spleen', srgb(0x5a1530), 0.3, 0.2, 0.6),
 'Pancreas': mat('pancreas', srgb(0xe0b08a), 0.4, 0.3, 0.4, 0.5),
 'Kidney': mat('kidney', srgb(0x7a2418), 0.3, 0.2, 0.6),
 'Gut': mat('gut', srgb(0xd89a88), 0.3, 0.4, 0.6, 0.2),
 'SmallIntestine': mat('si', srgb(0xe0a090), 0.3, 0.4, 0.6, 0.2),
 'Colon': mat('colon', srgb(0xc88a78), 0.3, 0.4, 0.6, 0.3),
 'Bladder': mat('bladder', srgb(0xe0b0a0), 0.3, 0.3, 0.6),
 'Trachea': mat('trachea', srgb(0xe8d0c0), 0.4, 0.2, 0.4),
 'Bone': mat('bone', srgb(0xd8c8a8), 0.5, 0.05, 0.1, 0.3),
 'Cartilage': mat('cart', srgb(0xd8dcd8), 0.3, 0.3, 0.5),
 'Brain': mat('brain', srgb(0xc98a90), 0.3, 0.4, 0.6, 0.5, ((0.45, 0.2, 0.22), (0.62, 0.36, 0.38), 50)),
}
LINED = {}
def lined(m):
    if m.name in LINED: return LINED[m.name]
    l = m.copy(); nt = l.node_tree; out = nt.nodes['Material Output']; b = nt.nodes['Principled BSDF']
    g = nt.nodes.new('ShaderNodeNewGeometry'); mx = nt.nodes.new('ShaderNodeMixShader')
    fl = nt.nodes.new('ShaderNodeBsdfPrincipled'); fl.inputs['Base Color'].default_value = (0.12, 0.005, 0.01, 1); fl.inputs['Roughness'].default_value = 0.3
    nt.links.new(g.outputs['Backfacing'], mx.inputs['Fac']); nt.links.new(b.outputs[0], mx.inputs[1]); nt.links.new(fl.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], out.inputs['Surface']); LINED[m.name] = l; return l
CUT = mat('cut', srgb(0x7a0a10), 0.2, 0.05, 0.9, 0.8, ((0.09, 0.0, 0.005), (0.32, 0.015, 0.02), 70))
FAT = mat('fat', srgb(0xd89a88), 0.3, 0.2, 0.6, 0.5)
BONECUT = mat('bonecut', srgb(0xe9dcc0), 0.55, bump=0.4)
for ob in bpy.data.objects:
    if ob.type != 'MESH': continue
    for s in ob.material_slots:
        n = s.material.name if s.material else ''
        if n.startswith('MAT_Eye'): continue
        if n.startswith('MAT_Organ_'):
            k = n[10:]
            s.material = CUT if k.endswith('_Cut') else MATS.get(k, MATS['Gut'])
            if k == 'Bone_Cut': s.material = BONECUT
            if k == 'Brain_Cut': s.material = MATS['Brain']
        elif n in MATS: s.material = MATS[n]
    if ob.name.startswith('ORG_'): ob.location.x += 0.0015
    elif ob.name.startswith('SM_ApeDummy'):
        for s_ in ob.material_slots: s_.material = lined(s_.material)
    for p in ob.data.polygons: p.use_smooth = True

J = json.load(open(A + 'ape-dummy.json'))
import math as _m
bpy.context.view_layer.update()
br = [o for o in bpy.data.objects if o.name.startswith(('ORG_brain_', 'ORG_cerebellum'))]
hc = [c for c in J['pieces']['head_L']['caps'] if c['joint'] == 'mid'][0]
o_, u_, v_ = G(hc['origin']), G(hc['u']), G(hc['v'])
uv = [((p - o_).dot(u_), (p - o_).dot(v_)) for o in br for p in (o.matrix_world @ v.co for v in o.data.vertices)]
u0, u1 = min(a for a, b in uv), max(a for a, b in uv); v0, v1 = min(b for a, b in uv), max(b for a, b in uv)
cu, cv, ru, rv = (u0 + u1) / 2, (v0 + v1) / 2, (u1 - u0) / 2 * 1.07 + 0.003, (v1 - v0) / 2 * 1.07 + 0.003
print('BRAINHOLE', cu, cv, ru, rv)
hc['holes'] = [[(cu + ru * _m.cos(t / 40 * 2 * _m.pi), cv + rv * _m.sin(t / 40 * 2 * _m.pi)) for t in range(40)]]
def poly_mesh(name, polys, m, origin, u, v, n, off):
    verts, faces = [], []
    for outer, holes in polys:
        loops = [[Vector((x, y, 0)) for x, y in outer]] + [[Vector((x, y, 0)) for x, y in h] for h in holes]
        flat = [p for l in loops for p in l]
        tris = geometry.tessellate_polygon(loops)
        b = len(verts)
        for p in flat: verts.append(origin + u * p.x + v * p.y + n * off)
        faces += [(b + t[0], b + t[2], b + t[1]) for t in tris]
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob); me.materials.append(m)
    return ob
for pname, pc in J['pieces'].items():
    if not pname.endswith('_L'): continue
    for c in pc['caps']:
        if c['joint'] != 'mid': continue
        o, u, v, n = G(c['origin']), G(c['u']), G(c['v']), G(c['n'])
        P = Polygon(c['outline'], c['holes'])
        poly_mesh('cap', [(list(P.exterior.coords)[:-1], [list(h.coords)[:-1] for h in P.interiors])], CUT, o, u, v, n, 0)
        band = P.difference(P.buffer(-0.0035))
        gs = [band] if band.geom_type == 'Polygon' else list(band.geoms)
        poly_mesh('band', [(list(g.exterior.coords)[:-1], [list(h.coords)[:-1] for h in g.interiors]) for g in gs], FAT, o, u, v, n, 0.0008)
        if c.get('ring'):
            for h in P.interiors:
                H = Polygon(h.coords); R = H.buffer(0.006).difference(H)
                poly_mesh('skull', [(list(R.exterior.coords)[:-1], [list(x.coords)[:-1] for x in R.interiors])], BONECUT, o, u, v, n, 0.0009)

sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = int(sys.argv[-1]) if sys.argv[-1].isdigit() else 64
sc.cycles.use_denoising = True
try: sc.view_settings.view_transform = 'Standard'
except Exception: pass
sc.render.resolution_x, sc.render.resolution_y = 1200, 1500
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.03, 0.035, 0.045, 1)
def light(name, loc, power, size, color=(1, 1, 1)):
    ld = bpy.data.lights.new(name, 'AREA'); ld.energy = power; ld.size = size; ld.color = color
    ob = bpy.data.objects.new(name, ld); sc.collection.objects.link(ob); ob.location = loc
    d = Vector((0, 0, 0.5)) - Vector(loc); ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
light('key', (1.4, -1.2, 1.4), 120, 1.2)
light('fill', (1.3, 1.4, 0.6), 35, 1.5, (0.85, 0.9, 1))
light('rim', (-1.0, 0.8, 1.6), 120, 0.8)
cd = bpy.data.cameras.new('cam'); cd.lens = 70
cam = bpy.data.objects.new('cam', cd); sc.collection.objects.link(cam); sc.camera = cam
def shot(pos, look, lens, out):
    cam.location = pos; cd.lens = lens
    cam.rotation_euler = (Vector(look) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = out; bpy.ops.render.render(write_still=True)
shot((1.75, -0.9, 0.62), (0, -0.02, 0.5), 62, '/tmp/ape-insides-full.png')
sc.render.resolution_x, sc.render.resolution_y = 1400, 1050
shot((0.78, -0.5, 0.52), (0, 0.0, 0.45), 55, '/tmp/ape-insides-chest.png')
shot((0.5, -0.38, 0.92), (0, 0.0, 0.86), 50, '/tmp/ape-insides-head.png')

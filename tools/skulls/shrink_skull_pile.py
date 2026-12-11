# Turns Shady's "ape skulls and bones" model (a Tripo export: 5 M triangles, 158 MB) into a light
# prop for the Quest browser. Made by Shady with Tripo.
#   python3 -I tools/skulls/shrink_skull_pile.py "<upload>.glb" 03-ape-gore-playground/assets/skull-pile.glb
# Steps: weld the UV-seam duplicates, decimate to 200 k, cut off the furred ape head that sits on top
# (a core ellipsoid round it plus fur/skin-coloured faces in a wider one), keep the main shell, cap the
# holes with the darkest spot of the colour map (they read as deep gaps between skulls), then decimate to
# NEAR triangles and a FAR copy for distance (both in one GLB: SkullPile, SkullPile_far). 512 px JPEG
# colour + normal maps; the roughness/metal map is dropped (roughness 0.8).
import sys, bpy, bmesh, numpy as np
src, dst = sys.argv[1], sys.argv[2]
NEAR, FAR = 6000, 2500
HEAD_C = np.array([-0.01, 0.01, 0.47])     # Blender axes (z up), metres, from where the fur faces sit
HEAD_CORE = np.array([0.15, 0.17, 0.17])   # always cut inside this ellipsoid
HEAD_WIDE = np.array([0.27, 0.29, 0.24])   # inside this one, cut faces whose colour is fur or ape skin
APE_HUE = 31                               # fur ~23 deg, face skin < 31; bone is ~38

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = next(o for o in bpy.data.objects if o.type == 'MESH')
bpy.context.view_layer.objects.active = o
o.select_set(True)
me = o.data

def decimate(obj, tris):
    m = obj.modifiers.new('dec', 'DECIMATE')
    m.decimate_type = 'COLLAPSE'
    m.ratio = min(1.0, tris / len(obj.data.polygons))
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=m.name)

bm = bmesh.new(); bm.from_mesh(me)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.00005)
bm.to_mesh(me); bm.free()
decimate(o, 200000)
print('decimated to', len(me.polygons))

base = next(i for i in bpy.data.images if i.name.endswith('basecolor'))
W, H = base.size
px = np.empty(W * H * 4, np.float32); base.pixels.foreach_get(px); px = px.reshape(H, W, 4)
def colour(u, v):
    return px[min(H - 1, max(0, int((v % 1) * H))), min(W - 1, max(0, int((u % 1) * W))), :3]
def hue_val(c):
    mx, mn = c.max(), c.min(); d = max(mx - mn, 1e-5); r, g, b = c
    h = (((g - b) / d) % 6 if mx == r else ((b - r) / d + 2 if mx == g else (r - g) / d + 4)) * 60
    return h, mx

bm = bmesh.new(); bm.from_mesh(me)
uvl = bm.loops.layers.uv.active
def face_uv(f):
    return sum(l[uvl].uv.x for l in f.loops) / len(f.loops), sum(l[uvl].uv.y for l in f.loops) / len(f.loops)
kill = []
for f in bm.faces:
    p = np.array(f.calc_center_median())
    if (((p - HEAD_C) / HEAD_CORE) ** 2).sum() < 1:
        kill.append(f)
    elif (((p - HEAD_C) / HEAD_WIDE) ** 2).sum() < 1:
        h, val = hue_val(colour(*face_uv(f)))
        if h < APE_HUE and val < 0.85:
            kill.append(f)
print('ape head faces cut', len(kill))
bmesh.ops.delete(bm, geom=kill, context='FACES')
# keep the main shell (bits of muzzle and ears float free after the cut)
bm.faces.ensure_lookup_table()
seen, islands = set(), []
for f in bm.faces:
    if f.index in seen: continue
    stack, isl = [f], []; seen.add(f.index)
    while stack:
        g = stack.pop(); isl.append(g)
        for e in g.edges:
            for n in e.link_faces:
                if n.index not in seen: seen.add(n.index); stack.append(n)
    islands.append(isl)
islands.sort(key=len, reverse=True)
bmesh.ops.delete(bm, geom=[f for isl in islands[1:] for f in isl], context='FACES')
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
# caps take the centre of the darkest 33x33 px patch of the colour map, so they stay dark at 512 px
lum = px[:, :, :3].sum(2); k = 16
cs = np.pad(lum, ((k + 1, k), (k + 1, k)), mode='edge').cumsum(0).cumsum(1)
box = cs[2 * k + 1:, 2 * k + 1:] - cs[:-2 * k - 1, 2 * k + 1:] - cs[2 * k + 1:, :-2 * k - 1] + cs[:-2 * k - 1, :-2 * k - 1]
y, x = np.unravel_index(np.argmin(box), box.shape)
CAP_UV = ((x + 0.5) / W, (y + 0.5) / H)
print('cap texel', CAP_UV, lum[y, x])
caps = bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=100000)['faces']
caps = bmesh.ops.triangulate(bm, faces=caps)['faces']
for f in caps:
    for l in f.loops: l[uvl].uv = CAP_UV
bm.normal_update(); bm.to_mesh(me); bm.free()
print('holes capped', len(caps))

# the far copy is decimated from the same 200 k mesh (decimating the near one again crumples it)
far = o.copy(); far.data = me.copy()
bpy.context.scene.collection.objects.link(far)
for ob, n in ((o, NEAR), (far, FAR)):
    decimate(ob, n)
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.shade_smooth()

# material: colour + normal, constant roughness
mat = me.materials[0]; nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
for s in ('Roughness', 'Metallic'):
    for l in list(bsdf.inputs[s].links): nt.links.remove(l)
bsdf.inputs['Roughness'].default_value = 0.8
bsdf.inputs['Metallic'].default_value = 0.0
for n in list(nt.nodes):
    if n.type == 'TEX_IMAGE' and n.image and n.image.name.endswith('_rm'): nt.nodes.remove(n)
for img in bpy.data.images:
    if img.size[0] > 512: img.scale(512, 512)
    img.name = 'skullpile_' + img.name.split('_')[-1]

o.name = me.name = mat.name = 'SkullPile'
far.name = far.data.name = 'SkullPile_far'
for ob in (o, far):
    print('fixed invalid geometry' if ob.data.validate(clean_customdata=False) else 'mesh valid', ob.name)
print('near', len(me.polygons), 'far', len(far.data.polygons))
bpy.ops.object.select_all(action='DESELECT')
o.select_set(True); far.select_set(True)
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', use_selection=True, export_image_format='JPEG',
                          export_jpeg_quality=82, export_yup=True, export_tangents=False, export_apply=True)

# Turns Shady's "skeleton statue" model (a Tripo export: 5 M triangles, 158 MB, a skull-faced ape statue
# on a pedestal with bones) into a light prop in our own look for the Bonegrin map. Made by Shady with Tripo.
#   python3 -I tools/statue/shrink_statue.py "<upload>.glb" 03-ape-gore-playground/assets/statue.glb
# Our look, not the raw Tripo texture (Shady: nothing AI-made ships as it came out): the 2 k colour, normal
# and roughness maps are dropped. Each vertex takes a flat colour instead: grey stone shaded by how dark
# the original was there (so the eye sockets and creases stay dark), simple moss patches where the
# original had moss (its moss amount smoothed over the surface, then cut at a level, so the blotches become
# a few clean patches), bone white for the bones on the pedestal, and old blood on the teeth, chin and
# pedestal. The Tripo surface is voxel remeshed first (VOXEL, 3 mm: its own triangles fold into dark
# cracks when decimated), coloured from the original by nearest point, then decimated: the skull face
# keeps HEAD triangles (teeth, sockets), the rest shares NEAR; a FAR copy for distance (one GLB: Statue,
# Statue_far). Smooth shaded; FLAT=1 gives cut-stone facets (4x bigger file).
import os, sys, bpy, bmesh, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
src, dst = sys.argv[1], sys.argv[2]
NEAR, FAR, HEAD = int(os.environ.get('NEAR', 10000)), int(os.environ.get('FAR', 2500)), int(os.environ.get('HEAD', 5000))
FLAT = os.environ.get('FLAT', '0') == '1'
# colours (sRGB 0..1)
STONE = np.array([0.42, 0.41, 0.39])
MOSS = np.array([0.20, 0.25, 0.14])
MOSS_SHARE = float(os.environ.get('MOSS', 16))   # % of the surface
VOXEL = float(os.environ.get('VOXEL', 0.003))    # m, on the 1 m tall model

def barycentric(p, a, b, c):
    v0, v1, v2 = b - a, c - a, p - a
    d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1
    den = d00 * d11 - d01 * d01
    if abs(den) < 1e-14: return np.array([1.0, 0.0, 0.0])
    v = (d11 * d20 - d01 * d21) / den; w = (d00 * d21 - d01 * d20) / den
    return np.clip(np.array([1 - v - w, v, w]), 0, 1)
BONE = np.array([0.81, 0.78, 0.69])   # the map's bones (0xcfc6b0)
BLOOD = np.array([0.15, 0.02, 0.02])

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = next(o for o in bpy.data.objects if o.type == 'MESH')
bpy.context.view_layer.objects.active = o
o.select_set(True)
me = o.data

def ntris(mesh): return sum(len(p.vertices) - 2 for p in mesh.polygons)
def decimate(obj, tris):
    m = obj.modifiers.new('dec', 'DECIMATE')
    m.decimate_type = 'COLLAPSE'
    m.ratio = min(1.0, tris / ntris(obj.data))
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=m.name)

if len(me.polygons) > 300000:
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.00005)
    bm.to_mesh(me); bm.free()
    decimate(o, 200000)
print('working mesh', len(me.polygons))

# ---- a clean surface: voxel remesh (decimating Tripo's mesh straight down leaves slivers that shade as
# dark cracks), colours then come from the original by the nearest point ----
ref = o
o = ref.copy(); o.data = ref.data.copy(); bpy.context.scene.collection.objects.link(o)
r = o.modifiers.new('remesh', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = VOXEL; r.adaptivity = 0
bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
bpy.ops.object.modifier_apply(modifier=r.name)
me = o.data
print('remeshed', len(me.polygons))

base = next(i for i in bpy.data.images if 'basecolor' in i.name.lower())
W, H = base.size
px = np.empty(W * H * 4, np.float32); base.pixels.foreach_get(px); px = px.reshape(H, W, 4)[:, :, :3]
rme = ref.data
rme.calc_loop_triangles()
tri_loops = np.empty(len(rme.loop_triangles) * 3, np.int32); rme.loop_triangles.foreach_get('loops', tri_loops); tri_loops = tri_loops.reshape(-1, 3)
tri_poly = np.empty(len(rme.loop_triangles), np.int32); rme.loop_triangles.foreach_get('polygon_index', tri_poly)
ruv = np.empty(len(rme.loops) * 2, np.float32); rme.uv_layers.active.data.foreach_get('uv', ruv); ruv = ruv.reshape(-1, 2)
rlv = np.empty(len(rme.loops), np.int32); rme.loops.foreach_get('vertex_index', rlv)
rco = np.empty(len(rme.vertices) * 3, np.float32); rme.vertices.foreach_get('co', rco); rco = rco.reshape(-1, 3)
verts_list = [tuple(v) for v in rco]
bvh = BVHTree.FromPolygons(verts_list, [tuple(rlv[t]) for t in tri_loops], all_triangles=True)
nv = len(me.vertices)
co = np.empty(nv * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)   # Blender: z up
col = np.zeros((nv, 3))
for i in range(nv):
    hit = bvh.find_nearest(Vector(co[i]))
    if hit[0] is None: continue
    p, _, ti, _ = hit
    a, b, c = rco[rlv[tri_loops[ti]]]
    w = barycentric(np.array(p), a, b, c)
    u, v = (ruv[tri_loops[ti]] * w[:, None]).sum(0)
    col[i] = px[min(H - 1, max(0, int(v % 1 * H))), min(W - 1, max(0, int(u % 1 * W)))]
zmin, zmax = co[:, 2].min(), co[:, 2].max(); hgt = (co[:, 2] - zmin) / (zmax - zmin)

# neighbours, for smoothing values over the surface
ev = np.empty(len(me.edges) * 2, np.int32); me.edges.foreach_get('vertices', ev); ev = ev.reshape(-1, 2)
deg = np.bincount(ev.ravel(), minlength=nv).astype(float)
def smooth(a, n):
    a = a.astype(float).copy()
    for _ in range(n):
        s = np.zeros_like(a); np.add.at(s, ev[:, 0], a[ev[:, 1]]); np.add.at(s, ev[:, 1], a[ev[:, 0]])
        a = 0.5 * a + 0.5 * s / np.maximum(deg, 1)
    return a

lum = col @ np.array([0.2126, 0.7152, 0.0722])
green = col[:, 1] - 0.5 * (col[:, 0] + col[:, 2])
sat = col.max(1) - col.min(1)
shade = np.clip(smooth(lum, 10) / np.median(lum), 0.3, 1.35) ** 1.15                # creases and sockets dark (smoothed: sharp jumps turn into shards once decimated)
# moss: where the original was greenest, mostly on surfaces that face up (rain and dirt settle there)
nrm = np.empty(nv * 3, np.float32); me.vertices.foreach_get('normal', nrm); nrm = nrm.reshape(-1, 3)
mg = smooth(green, 25) * (0.35 + 0.65 * np.clip(nrm[:, 2], 0, 1))
thr = np.percentile(mg, 100 - MOSS_SHARE)
moss = np.clip((mg - thr) / (0.15 * thr) + 0.5, 0, 1)
# bones: the brightest bits on the pedestal
low = hgt < 0.11
bone = (low & (lum > np.percentile(lum[low], 90)) & (sat < 0.08)).astype(float)
bone = np.clip((smooth(bone, 2) - 0.25) / 0.25, 0, 1)
# old blood: on the teeth and chin (the face looks along -y in Blender axes) and round the pedestal top
front = co[:, 1] < (co[:, 1].min() + 0.12 * (co[:, 1].max() - co[:, 1].min()))
rng = np.random.default_rng(7)
noise = smooth(rng.random(nv), 8)
noise = (noise - noise.min()) / (np.ptp(noise) + 1e-9)
blood = (front & (hgt > 0.63) & (hgt < 0.77)).astype(float) * (noise > 0.5)
blood += ((hgt < 0.13) & (noise > 0.62)).astype(float)
blood = np.clip(smooth(np.clip(blood, 0, 1), 2) * 2.0, 0, 0.9) * (1 - bone * 0.7)

c = STONE[None, :] * (1 - moss[:, None]) + MOSS[None, :] * moss[:, None]
c = c * (1 - bone[:, None]) + BONE[None, :] * bone[:, None]
c = c * (1 - blood[:, None]) + BLOOD[None, :] * blood[:, None]
grain = 0.92 + 0.16 * smooth(rng.random(nv), 4)   # a little unevenness in the stone, like the map's stone
grain = 1 + (grain - grain.mean()) * 2.5
c = c * shade[:, None] * grain[:, None]
c = np.clip(c, 0, 1)
lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)                # glTF vertex colours are linear
attr = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
rgba = np.concatenate([lin, np.ones((nv, 1))], 1).astype(np.float32).ravel()
attr.data.foreach_set('color', rgba)
me.color_attributes.active_color = attr
print('moss', round(float((moss > 0.5).mean()), 3), 'bone', round(float((bone > 0.5).mean()), 3), 'blood', round(float((blood > 0.3).mean()), 3))

# ---- material: just the vertex colour (the textures go) ----
while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
bpy.data.objects.remove(ref)
mat = bpy.data.materials.new('Statue'); mat.use_nodes = True
nt = mat.node_tree; bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'
nt.links.new(vc.outputs['Color'], bsdf.inputs['Base Color'])
bsdf.inputs['Roughness'].default_value = 0.9
me.materials.clear(); me.materials.append(mat)
for img in list(bpy.data.images): bpy.data.images.remove(img)

far = o.copy(); far.data = me.copy()
bpy.context.scene.collection.objects.link(far)
# the face keeps more of its triangles up close (teeth, sockets): the skull is decimated to HEAD triangles
# first, on its own, then everything else down to the total
head = [i for i in range(nv) if hgt[i] > 0.6 and co[i, 1] < 0.0]
def decimate_group(obj, idx, tris):
    vg = obj.vertex_groups.new(name='dec'); vg.add(idx, 1.0, 'REPLACE')
    m = obj.modifiers.new('dec', 'DECIMATE'); m.decimate_type = 'COLLAPSE'; m.vertex_group = vg.name; m.vertex_group_factor = 1
    m.ratio = min(1.0, tris / ntris(obj.data))
    bpy.ops.object.select_all(action='DESELECT'); obj.select_set(True); bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=m.name)
    obj.vertex_groups.remove(obj.vertex_groups['dec'])   # (vg goes stale once the modifier is applied)
total = ntris(me)
head_now = sum(len(p.vertices) - 2 for p in me.polygons if all(hgt[v] > 0.6 and co[v, 1] < 0.0 for v in p.vertices))
decimate_group(o, head, total - head_now + HEAD)
# what is left: everything outside the skull region (by position: decimation renumbered the vertices)
rest_idx = [v.index for v in o.data.vertices if not (v.co.z > zmin + 0.6 * (zmax - zmin) and v.co.y < 0.0)]
decimate_group(o, rest_idx, NEAR)
decimate(far, FAR)
for ob in (o, far):
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.shade_flat() if FLAT else bpy.ops.object.shade_smooth()
o.name = me.name = 'Statue'
far.name = far.data.name = 'Statue_far'
for ob in (o, far):
    print('fixed invalid geometry' if ob.data.validate(clean_customdata=False) else 'mesh valid', ob.name, ntris(ob.data), 'triangles')
bpy.ops.object.select_all(action='DESELECT')
o.select_set(True); far.select_set(True)
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', use_selection=True, export_yup=True, export_tangents=False,
                          export_apply=True, export_vertex_color='ACTIVE', export_texcoords=False)
print('wrote', dst, os.path.getsize(dst))

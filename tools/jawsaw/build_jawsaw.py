# Makes the game's Jawsaw from Shady's model (Tripo, 19,000 triangles in one piece): shrinks it for the Quest browser
# and takes it apart, so that its chain can run and its cord can be pulled.
#   python3 tools/jawsaw/build_jawsaw.py "<upload>.glb" 03-ape-gore-playground/assets/jawsaw.glb
# Out come three meshes, in the frame of the game's guns (the saw points down -z, top +y, the origin in the middle of
# the red grip), in metres:
#   body   everything that keeps still
#   cord   the pull handle; its origin is where it hangs from the starter wheel
#   chain  the teeth, straightened out: x across, y out from the bar, z along the chain (0..L). weapons/jawsaw.js
#          bends it round the bar again and moves it. The links are nine of the model's own, one after the other
# The numbers of the bar (BAR) go into the file as the chain's extras, so the game bends it round the same bar.
import sys, math, bpy, bmesh, numpy as np
from mathutils import Vector, Matrix
src, dst = sys.argv[1], sys.argv[2]
SCALE = 0.85                                   # m for the whole length of it
GRIP = Vector((0.424, 0, 0.1175))              # the middle of the red grip, in the model's units (tip at -x, up +z)
BODY_TRIS, LINK_TRIS = 5880, 60
# the bar the chain runs round: a circle at the nose, one inside the engine [x, z, radius], measured on the model
NOSE, BACK = (-0.395, 0.1425, 0.0785), (0.13, 0.1275, 0.0625)
HALF, DEEP = 0.0268, 0.0185                    # half the chain's width, how far its sides reach in from its back
CUTS = [-0.3445, -0.310, -0.2755, -0.241, -0.2065, -0.172, -0.1375, -0.102, -0.068, -0.033]   # between the links on top
LINKS = 43
CHAIN_END = 0.052                              # the old chain is taken off up to here (x); behind that is the engine

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
ob = next(o for o in bpy.context.scene.objects if o.type == 'MESH')
ob.data.transform(ob.matrix_world); ob.matrix_world = Matrix()
mat = ob.data.materials[0]
base = bmesh.new(); base.from_mesh(ob.data)
bmesh.ops.remove_doubles(base, verts=base.verts, dist=1e-5)
bmesh.ops.triangulate(base, faces=base.faces)

# the loop: two straights that touch both circles, and the two arcs. s runs with the teeth: along the top to the engine,
# round in there, back along the bottom, round the nose
def loop():
    (x0, z0, r0), (x1, z1, r1) = NOSE, BACK
    d = math.hypot(x1 - x0, z1 - z0); ax = math.atan2(z1 - z0, x1 - x0); t = math.asin((r0 - r1) / d)
    top, bot = ax + math.pi / 2 - t, ax - math.pi / 2 + t          # which way is out, on each straight
    run = math.sqrt(d * d - (r0 - r1) ** 2)
    return dict(top=top, bot=bot, run=run, back=r1 * (top - bot), nose=r0 * (2 * math.pi - (top - bot)))
P = loop()
L = 2 * P['run'] + P['back'] + P['nose']
def cut(bm, co, no, faces=None):
    faces = list(faces if faces is not None else bm.faces)
    geom = faces + list({e for f in faces for e in f.edges}) + list({v for f in faces for v in f.verts})
    bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-6, plane_co=co, plane_no=no)

# ---------- the links ----------
out = Vector((math.cos(P['top']), 0, math.sin(P['top']))); along = Vector((out.z, 0, -out.x))   # (along the top, toward the engine)
start = Vector((NOSE[0], 0, NOSE[1])) + out * NOSE[2]
pitch = L / LINKS
kits = []
for a, b in zip(CUTS, CUTS[1:]):
    bm = base.copy()
    sa, sb = (a - start.x) / along.x, (b - start.x) / along.x
    def inside(p, e=0.0): q = p - start; s = q.dot(along); n = q.dot(out); return sa - e < s < sb + e and n > -DEEP - e and abs(p.y) < HALF + e and n < 0.06
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not any(inside(v.co, 0.03) for v in f.verts)], context='FACES')
    for co, no in ((start + along * sa, along), (start + along * sb, along), (start - out * DEEP, out), (Vector((0, HALF, 0)), Vector((0, 1, 0))), (Vector((0, -HALF, 0)), Vector((0, 1, 0)))): cut(bm, co, no)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not inside(f.calc_center_median())], context='FACES')
    # (what faces in from the inside of the shell is not the link's skin)
    for v in bm.verts:
        q = v.co - start
        v.co = Vector((v.co.y, q.dot(out), (q.dot(along) - sa) / (sb - sa) * pitch))
    kits.append(bm)

def to_object(bm, name, tris=None, keep_ends=False):
    me = bpy.data.meshes.new(name); bm.normal_update(); bm.to_mesh(me); me.materials.clear(); me.materials.append(mat)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    n = len(me.polygons)
    if tris and n > tris:
        m = o.modifiers.new('d', 'DECIMATE'); m.ratio = tris / n; m.use_collapse_triangulate = True
        if keep_ends:   # the ends of a link have to meet the next one's
            g = o.vertex_groups.new(name='k'); g.add([v.index for v in me.vertices if 1e-4 < v.co.z < pitch - 1e-4], 1, 'REPLACE'); m.vertex_group = 'k'
        dg = bpy.context.evaluated_depsgraph_get(); me2 = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        o.modifiers.clear(); o.data = me2; o.vertex_groups.clear()
    print(name, n, '->', len(o.data.polygons))
    return o
links = [to_object(k, f'link{i}', LINK_TRIS) for i, k in enumerate(kits)]
chain = bmesh.new()
for i in range(LINKS):
    me = links[i % len(links)].data.copy()
    me.transform(Matrix.Translation((0, 0, i * pitch)))
    chain.from_mesh(me)

# ---------- the body without its chain ----------
def rim(n, k=9):   # corners' planes of the bar at n out from the chain's back: [point, out]
    pl = [(P['top'], NOSE), (P['bot'], NOSE)]
    pl += [(P['top'] + (2 * math.pi - (P['top'] - P['bot'])) * (i + 1) / (k + 1), NOSE) for i in range(k)]
    return [(Vector((c[0], 0, c[1])) + Vector((math.cos(a), 0, math.sin(a))) * (c[2] + n), Vector((math.cos(a), 0, math.sin(a)))) for a, c in pl]
planes = rim(-0.0095)
body = base.copy()
near = lambda f: f.calc_center_median().x < CHAIN_END + 0.03 and min(abs(v.co.y) for v in f.verts) < HALF + 0.01
cut(body, Vector((CHAIN_END, 0, 0)), Vector((1, 0, 0)), [f for f in body.faces if near(f)])
for y in (HALF, -HALF): cut(body, Vector((0, y, 0)), Vector((0, 1, 0)), [f for f in body.faces if near(f)])
for co, no in planes: cut(body, co, no, [f for f in body.faces if near(f)])
def on_rim(f):
    c = f.calc_center_median()
    return c.x < CHAIN_END and c.z < 0.27 and abs(c.y) < HALF and any((c - co).dot(no) > 1e-5 for co, no in planes)
gone = [f for f in body.faces if on_rim(f)]
print('chain faces taken off', len(gone))
bmesh.ops.delete(body, geom=gone, context='FACES')

# ---------- the pull handle ----------
KNOB, ROD = Vector((0.2235, -0.1, 0.124)), Vector((0.344, 0, -0.94)).normalized()
AT = 0.036                                     # cut this far down the rod, just under the wheel
near = [f for f in body.faces if f.calc_center_median().y < -0.045 and f.calc_center_median().z < 0.12 and 0.2 < f.calc_center_median().x < 0.31]
cut(body, KNOB + ROD * AT, ROD, near)
seed = min(body.verts, key=lambda v: v.co.y + (0 if v.co.z < 0.05 else 1))
seen, todo = {seed}, [seed]
while todo:
    for e in todo.pop().link_edges:
        for v in e.verts:
            if v not in seen and (v.co - KNOB).dot(ROD) > AT - 1e-5: seen.add(v); todo.append(v)
cord = body.copy(); idx = {v.index for v in seen} if not body.verts.index_update() else set()
idx = {v.index for v in seen}
bmesh.ops.delete(body, geom=[f for f in body.faces if all(v in seen for v in f.verts)], context='FACES')
cord.verts.ensure_lookup_table()
bmesh.ops.delete(cord, geom=[f for f in cord.faces if not all(v.index in idx for v in f.verts)], context='FACES')
ends = [v.co for v in cord.verts if v.link_faces and abs((v.co - KNOB).dot(ROD) - AT) < 1e-4]
HANG = sum(ends, Vector()) / len(ends)
print('cord', len(cord.faces), 'hangs at', HANG[:], 'rod r', max((e - HANG).length for e in ends), 'span', [round(max(v.co[i] for v in cord.verts if v.link_faces) - min(v.co[i] for v in cord.verts if v.link_faces), 3) for i in range(3)])

# ---------- into the game's frame ----------
F = Matrix(((0, 1, 0, 0), (0, 0, 1, 0), (1, 0, 0, 0), (0, 0, 0, 1)))    # x: across, y: up, z: back
S = Matrix.Scale(SCALE, 4)
def finish(o, m):
    o.data.transform(m); o.data.update()
    for v in o.data.polygons: v.use_smooth = True
o_body = to_object(body, 'body', BODY_TRIS); finish(o_body, S @ F @ Matrix.Translation(-GRIP))
o_cord = to_object(cord, 'cord', 260); finish(o_cord, S @ F @ Matrix.Translation(-HANG))
o_cord.location = (S @ F @ Matrix.Translation(-GRIP)) @ HANG
o_chain = to_object(chain, 'chain'); finish(o_chain, S)
# a dark strip under the chain, so nobody looks into the hollow bar between two links
strip = bmesh.new(); uvl = strip.loops.layers.uv.new(o_body.data.uv_layers.active.name)
g = lambda x, z: (S @ F @ Matrix.Translation(-GRIP)) @ Vector((x, 0, z))
row = []
for i in range(25):
    if i in (0, 24):
        a = P['top'] if i == 0 else P['bot']; c = BACK
    else:
        a = P['top'] + (2 * math.pi - (P['top'] - P['bot'])) * (i - 1) / 22; c = NOSE
    q = g(c[0] + math.cos(a) * (c[2] - 0.0085), c[1] + math.sin(a) * (c[2] - 0.0085))
    row.append([strip.verts.new((s * 0.0215 * SCALE, q.y, q.z)) for s in (-1, 1)])
for a, b in zip(row, row[1:]):
    f = strip.faces.new((a[0], b[0], b[1], a[1])); f.smooth = True
    for l in f.loops: l[uvl].uv = (0.555, 1 - 0.045)                    # (a plain dark spot of the engine's paint)
strip.normal_update()
mid = Vector((0, *g(-0.2, 0.14)[1:]))
if sum((f.calc_center_median() - mid).dot(f.normal) for f in strip.faces) < 0: bmesh.ops.reverse_faces(strip, faces=strip.faces)
o_strip = to_object(strip, 'strip'); bpy.ops.object.select_all(action='DESELECT')
o_strip.select_set(True); o_body.select_set(True); bpy.context.view_layer.objects.active = o_body; bpy.ops.object.join()
to = lambda c: [round((c[1] - GRIP.z) * SCALE, 5), round((c[0] - GRIP.x) * SCALE, 5), round(c[2] * SCALE, 5)]   # [y, z, r]
o_chain['nose'], o_chain['back'], o_chain['length'] = to(NOSE), to(BACK), L * SCALE
print('nose', to(NOSE), 'back', to(BACK), 'length', L * SCALE, 'pitch', pitch * SCALE)

# ---------- its paint ----------
def grow(a, hole, n=7):   # the paint runs on past the edges of its islands, so the black between them never shows
    a = a.astype(np.float32); hole = hole.copy()
    for _ in range(n):
        s = np.zeros_like(a); w = np.zeros(hole.shape, np.float32); k = (~hole).astype(np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            s += np.roll(a * k[..., None], (dy, dx), (0, 1)); w += np.roll(k, (dy, dx), (0, 1))
        f = hole & (w > 0); a[f] = s[f] / w[f][:, None]; hole &= ~f
    return a
nodes = {l.to_socket.name: l.from_node for l in mat.node_tree.links}
imgs = {}
for img in bpy.data.images:
    if img.size[0]: imgs[img.name] = img
def pixels(img): a = np.empty(img.size[0] * img.size[1] * 4, np.float32); img.pixels.foreach_get(a); return a.reshape(img.size[1], img.size[0], 4)
color = next(i for i in imgs.values() if i.colorspace_settings.name == 'sRGB'); hole = pixels(color)[..., :3].sum(-1) < 0.012
for img in imgs.values():
    size = 1024 if img == color else 512
    a = pixels(img); a[..., :3] = grow(a[..., :3], hole); k = a.shape[0] // size
    a = a.reshape(size, k, size, k, 4).mean((1, 3)); a[..., 3] = 1
    if img == color: a[..., :3] = np.clip(a[..., :3] * 1.12, 0, 1)
    new = bpy.data.images.new(img.name + '_s', size, size); new.colorspace_settings.name = img.colorspace_settings.name
    new.pixels.foreach_set(a.ravel()); new.update(); new.pack()
    for n in mat.node_tree.nodes:
        if n.type == 'TEX_IMAGE' and n.image == img: n.image = new
mat.name = 'jawsaw'; mat.use_backface_culling = True

# (written y-up already: the exporter must not turn it)
bpy.ops.object.select_all(action='DESELECT')
for o in (o_body, o_cord, o_chain): o.select_set(True); o.data.name = o.name
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', use_selection=True, export_yup=False, export_extras=True, export_image_format='JPEG', export_jpeg_quality=86, export_apply=True, export_animations=False)
print('triangles', sum(len(o.data.polygons) for o in (o_body, o_cord, o_chain)))

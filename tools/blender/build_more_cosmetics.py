"""Model six cosmetics round the player ape and write 03-ape-gore-playground/assets/cosmetics-more.glb.

    pip install bpy scikit-image pillow
    python3 tools/blender/build_more_cosmetics.py [OUT.glb] [--blend FILE.blend] [--quick]

Cleaver in the head, bone crown, bone mask, eye patch, explorer's pack, torn cape. Everything is made here from
scratch (no outside models or pictures), and every piece is fitted by measuring assets/ape-player.glb: straps go
round a slice of the head, the mask is a shell grown from the face, the blood runs down the real forehead, the
pack and the cape lie on the real back. New head or body: put it in ape-player.glb, run this again, look at it.
Out: one node per piece in the ape's head frame, like cosmetics.glb (origin between the eyes, glTF axes, the face
looks down -z), all six on one material with one 1024 px set of pictures. The cape is two nodes: its fur collar
and, as a child with its origin at the back of the neck, the cloth that swings (cosmetics.js).
Blender axes in here: x to the ape's right, y forward, z up.
"""
import bpy, bmesh, sys, os, math, json, random
import numpy as np
from mathutils import Vector, Matrix, noise
from mathutils.bvhtree import BVHTree
from skimage.measure import marching_cubes
from scipy.ndimage import distance_transform_edt
HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, '..', '..', '03-ape-gore-playground', 'assets')
args = [a for a in sys.argv[1:]]
QUICK = '--quick' in args
BLEND = args[args.index('--blend') + 1] if '--blend' in args else None
OUT = args[0] if args and not args[0].startswith('--') else os.path.join(ASSETS, 'cosmetics-more.glb')
SIZE = 512 if QUICK else 1024
MOST = 3000              # triangles a piece
random.seed(4)
INFO = json.load(open(os.path.join(ASSETS, 'ape-player.json'))); e = INFO['eyes']
# The numbers below were written round the ape before rpgt's (Dec 30), eyes 0.703 up and 0.140 forward. The ape is put in
# that place, K times its size, and what is made round it is put back at the end.
K, NEW = 1.12, Vector((e[0], -e[2], e[1])); E = Vector((0, 0.1404, 0.7033))

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(ASSETS, 'ape-player.glb'))
dg = bpy.context.evaluated_depsgraph_get()
def grab(name):
    o = bpy.data.objects[name].evaluated_get(dg); bm = bmesh.new(); bm.from_mesh(o.to_mesh()); bm.transform(Matrix.Translation(E) @ Matrix.Scale(K, 4) @ Matrix.Translation(-NEW) @ o.matrix_world); return bm
headB, bodyB = grab('SM_ApePlayer_head'), grab('SM_ApePlayer_body')
headT, bodyT = BVHTree.FromBMesh(headB), BVHTree.FromBMesh(bodyB)
eyeR = INFO['eye']['r'] * K; EX = INFO['eye']['x'] * K; EYE = [Vector((s * EX, E.y, E.z)) for s in (-1, 1)]
for o in list(bpy.data.objects): bpy.data.objects.remove(o)

# ---------- making shapes ----------
MATS = {}
def mesh(name, V, F, mat, smooth=True):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in V], [], [tuple(f) for f in F]); me.validate()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    me.materials.append(MATS[mat]); me.shade_smooth() if smooth else None
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    return o
def use(o, mod, **kw):
    m = o.modifiers.new('m', mod)
    for k, v in kw.items(): setattr(m, k, v)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier=m.name); return o
def soft(o, w=0.002, seg=2, angle=0.6):
    use(o, 'BEVEL', width=w, segments=seg, limit_method='ANGLE', angle_limit=angle)
    o.data.shade_smooth(); return use(o, 'WEIGHTED_NORMAL', keep_sharp=True)
def sdf(name, f, lo, hi, step, mat, tris, smooth=2):
    """a surface from a distance function f(P Nx3) -> N, thinned to about `tris` triangles"""
    ax = [np.arange(a, b + step, step) for a, b in zip(lo, hi)]
    G = np.stack(np.meshgrid(*ax, indexing='ij'), -1)
    D = f(G.reshape(-1, 3)).reshape(G.shape[:3])
    V, F, _, _ = marching_cubes(D, 0.0, spacing=(step,) * 3)
    o = mesh(name, V + np.array(lo), F, mat)
    if smooth: use(o, 'SMOOTH', factor=0.5, iterations=smooth)
    n = len(o.data.polygons)
    if n > tris: use(o, 'DECIMATE', ratio=tris / n)
    o.data.shade_smooth(); return o
# distance functions
L = lambda v: np.sqrt((v * v).sum(-1))
def ball(P, c, r): return L(P - np.array(c)) - r
def egg(P, c, r): r = np.array(r); q = (P - np.array(c)) / r; k = L(q); return (k - 1) * r.min()
def rod(P, a, b, r0, r1=None):
    a, b = np.array(a, float), np.array(b, float); d = b - a; t = np.clip(((P - a) @ d) / (d @ d), 0, 1)
    return L(P - a - t[:, None] * d) - (r0 + ((r1 if r1 is not None else r0) - r0) * t)
def box(P, c, h, r=0.0): q = np.abs(P - np.array(c)) - (np.array(h) - r); return L(np.maximum(q, 0)) + np.minimum(q.max(-1), 0) - r
def join(k, *d):
    o = d[0]
    for b in d[1:]: h = np.clip(0.5 + 0.5 * (b - o) / k, 0, 1); o = b * (1 - h) + o * h - k * h * (1 - h)
    return o
def cut(k, a, b): return -join(k, -a, b)
def lumps(P, s, a, seed=0): return np.array([noise.noise(Vector(p) * s + Vector((seed, 0, 0))) for p in P]) * a if len(P) < 4e6 else 0
def signed(tree, P, reach=0.05):
    out = np.full(len(P), reach)
    for i, p in enumerate(P):
        co, n, _, d = tree.find_nearest(Vector(p), reach)
        if co is not None: out[i] = d if (Vector(p) - co).dot(n) > 0 else -d
    return out
def sweep(name, path, wide, thick, mat, up=None, closed=False, round_=0.35, scale=None, sides=8):
    """a strap along `path`: up(i) = the way its flat side faces"""
    path = [Vector(p) for p in path]; n = len(path); V = []; F = []
    prof = []
    for k in range(sides):   # a rounded flat bar
        a = (k + 0.5) / sides * 2 * math.pi; c, s = math.cos(a), math.sin(a)
        prof.append((math.copysign(abs(c) ** round_, c) * wide / 2, math.copysign(abs(s) ** round_, s) * thick / 2))
    for i, p in enumerate(path):
        t = (path[(i + 1) % n] - path[i - 1]) if closed else path[min(i + 1, n - 1)] - path[max(i - 1, 0)]
        t.normalize(); u = up(i, p); u = (u - t * u.dot(t)).normalized(); w = t.cross(u); s = scale(i / (n - 1)) if scale else 1
        V += [p + w * (a * s) + u * (b * s) for a, b in prof]
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        for k in range(sides): F.append((i * sides + k, i * sides + (k + 1) % sides, j * sides + (k + 1) % sides, j * sides + k))
    if not closed: F += [tuple(range(sides)), tuple(range((n - 1) * sides, n * sides))]
    o = mesh(name, V, F, mat); o.data.shade_smooth(); return use(o, 'WEIGHTED_NORMAL')
def even(P, n, closed=False):
    P = [Vector(p) for p in P]; Q = P + [P[0]] if closed else P
    d = np.r_[0, np.cumsum([(b - a).length for a, b in zip(Q, Q[1:])])]; s = np.linspace(0, d[-1], n + 1)[:-1] if closed else np.linspace(0, d[-1], n)
    A = np.array(Q); return [Vector(p) for p in np.c_[[np.interp(s, d, A[:, k]) for k in range(3)]].T]
def slice_hull(bm, co, no, n, out):
    """the tight loop a strap makes round a mesh in a plane: the hull of the slice, moved out by `out`"""
    no = Vector(no).normalized(); b = bm.copy()
    r = bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], plane_co=co, plane_no=no)
    pts = [v.co.copy() for v in r['geom_cut'] if isinstance(v, bmesh.types.BMVert)]
    x = Vector((1, 0, 0) if abs(no.x) < 0.9 else (0, 1, 0)); x = (x - no * x.dot(no)).normalized(); y = no.cross(x)
    P = sorted({(round(p.dot(x), 5), round(p.dot(y), 5)) for p in pts})
    def half(P):
        h = []
        for p in P:
            while len(h) > 1 and (h[-1][0] - h[-2][0]) * (p[1] - h[-2][1]) - (h[-1][1] - h[-2][1]) * (p[0] - h[-2][0]) <= 0: h.pop()
            h.append(p)
        return h
    H = half(P)[:-1] + half(P[::-1])[:-1]; k = Vector(co).dot(no); b.free()
    loop = even([x * a + y * c + no * k for a, c in H], n, True); mid = sum(loop, Vector()) / n
    nrm = [((loop[(i + 1) % n] - loop[i - 1]).cross(no)).normalized() for i in range(n)]
    nrm = [v if v.dot(p - mid) > 0 else -v for v, p in zip(nrm, loop)]
    return [p + v * out for p, v in zip(loop, nrm)], nrm
def onto(tree, p, out=0.0):
    co, n, _, _ = tree.find_nearest(Vector(p)); return co + n * out, n
def basis(z, x=(1, 0, 0)):
    z = Vector(z).normalized(); x = Vector(x); x = (x - z * x.dot(z)).normalized(); return Matrix((x, z.cross(x), z)).transposed().to_4x4()
def bone(name, a, b, r, mat='bone', knob=1.75, tris=260):
    """a small bone from a to b, two knobs at each end"""
    a, b = Vector(a), Vector(b); ln = (b - a).length; h = ln / 2
    def f(P):
        d = rod(P, (0, 0, -h + r), (0, 0, h - r), r * 0.8)
        for s in (-1, 1):
            for t in (-1, 1): d = join(r * 0.9, d, ball(P, (t * r * 0.75, 0, s * (h - r * 0.9)), r * knob * 0.62))
        return d + lumps(P, 60, r * 0.12, a.x * 90)
    m = r * 2.2; o = sdf(name, f, (-m, -m, -h - m), (m, m, h + m), max(r / 3.2, 0.0014), mat, tris)
    o.data.transform(Matrix.Translation((a + b) / 2) @ basis(b - a)); return o
def fang(name, root, tip, r, mat='bone', bend=(0, 0, 0), n=7, sides=8):
    root, tip = Vector(root), Vector(tip); V = []; F = []; R = basis(tip - root)
    for i in range(n):
        t = i / n; c = root.lerp(tip, t) + Vector(bend) * (4 * t * (1 - t)); q = r * (1 - t) ** 0.75 * (1.0 if t else 0.85)
        V += [c + R @ Vector((math.cos(k / sides * 6.2832) * q, math.sin(k / sides * 6.2832) * q * 0.8, 0)) for k in range(sides)]
    for i in range(n - 1):
        for k in range(sides): F.append((i * sides + k, i * sides + (k + 1) % sides, (i + 1) * sides + (k + 1) % sides, (i + 1) * sides + k))
    V.append(tip); F += [((n - 1) * sides + k, (n - 1) * sides + (k + 1) % sides, len(V) - 1) for k in range(sides)]; F.append(tuple(range(sides)))
    return mesh(name, V, F, mat)
def stitch(a, b, up, mat='thread', r=0.0016):
    a, b, up = Vector(a), Vector(b), Vector(up)
    return sweep('st', [a - up * 0.001, a.lerp(b, 0.2) + up * r * 1.2, a.lerp(b, 0.8) + up * r * 1.2, b - up * 0.001], r * 2, r * 1.6, mat, lambda i, p: up, round_=0.8, sides=6)

# ---------- what things are made of (painted in Cycles, then baked) ----------
def rgb(h): c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]; return [*(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c), 1]
def paint(name, a, b, worn, dirt, rough=0.8, metal=0.0, scale=30, stretch=(1, 1, 1), bump=0.5, edge=0.6, weave=0, bloody=0.0, rough_worn=None):
    """two tones in blotches, lighter worn edges, dirt in the corners; blood where the 'blood' attribute says"""
    m = bpy.data.materials.new(name); m.use_nodes = True; N, K = m.node_tree.nodes, m.node_tree.links; N.clear()
    def nd(t, **kw):
        n = N.new(t)
        for k, v in kw.items():
            if k.startswith('_'): setattr(n, k[1:], v)
            else: n.inputs[k.replace('__', ' ')].default_value = v
        return n
    link = K.new
    def math_(op, x, y=None, z=None, clamp=False):
        n = nd('ShaderNodeMath', _operation=op, _use_clamp=clamp)
        for i, v in enumerate((x, y, z)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: link(v, n.inputs[i])
        return n.outputs[0]
    def mix(f, x, y):
        n = nd('ShaderNodeMix', _data_type='RGBA'); link(f, n.inputs[0])
        for i, v in ((6, x), (7, y)):
            if isinstance(v, list): n.inputs[i].default_value = v
            else: link(v, n.inputs[i])
        return n.outputs[2]
    co = nd('ShaderNodeTexCoord'); mp = nd('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch; link(co.outputs['Object'], mp.inputs[0])
    big = nd('ShaderNodeTexNoise', Scale=scale, Detail=5.0, Roughness=0.6); link(mp.outputs[0], big.inputs['Vector'])
    fine = nd('ShaderNodeTexNoise', Scale=scale * 5, Detail=4.0, Roughness=0.7); link(mp.outputs[0], fine.inputs['Vector'])
    blot = math_('SMOOTH_MIN', math_('MULTIPLY_ADD', big.outputs[0], 3.2, -1.1, True), 1.0, 0.05)
    col = mix(blot, rgb(a), rgb(b)); hgt = math_('MULTIPLY_ADD', fine.outputs[0], 0.5, big.outputs[0])
    if weave:
        for ax in 'XZ':
            w = nd('ShaderNodeTexWave', _bands_direction=ax, Scale=weave, Distortion=1.2, Detail=1.0); link(co.outputs['Object'], w.inputs['Vector'])
            hgt = math_('MULTIPLY_ADD', w.outputs[1], 0.35, hgt)
    ao = nd('ShaderNodeAmbientOcclusion', Distance=0.03, _samples=8); cav = math_('SUBTRACT', 1.0, ao.outputs['AO'])
    dirty = math_('MULTIPLY', cav, math_('ADD', fine.outputs[0], 0.7), None, True); col = mix(math_('MULTIPLY', dirty, 1.25, None, True), col, rgb(dirt))
    bv = nd('ShaderNodeBevel', Radius=0.003, _samples=8); ge = nd('ShaderNodeNewGeometry'); dt = nd('ShaderNodeVectorMath', _operation='DOT_PRODUCT')
    link(bv.outputs[0], dt.inputs[0]); link(ge.outputs['Normal'], dt.inputs[1])
    wear = math_('MULTIPLY', math_('SUBTRACT', 1.0, dt.outputs['Value']), 14.0, None, True)
    wear = math_('MULTIPLY', math_('MULTIPLY', wear, math_('MULTIPLY_ADD', big.outputs[0], 2.4, -0.5, True)), math_('MULTIPLY', ao.outputs['AO'], edge), None, True)
    col = mix(wear, col, rgb(worn)); rgh = math_('ADD', math_('MULTIPLY_ADD', big.outputs[0], 0.25, rough - 0.125), math_('MULTIPLY', wear, (rough_worn or rough) - rough))
    at = nd('ShaderNodeAttribute', _attribute_name='blood')
    wet = math_('MULTIPLY_ADD', math_('ADD', at.outputs['Fac'], math_('MULTIPLY_ADD', big.outputs[0], 1.0, -0.62 + bloody)), 9.0, -3.2, True)
    if name != 'blood': col = mix(wet, col, mix(fine.outputs[0], rgb('#8a0a0c'), rgb('#4a0406'))); rgh = math_('ADD', math_('MULTIPLY', rgh, math_('SUBTRACT', 1.0, wet)), math_('MULTIPLY', wet, 0.28))
    bp = nd('ShaderNodeBump', Strength=bump, Distance=0.0015); link(hgt, bp.inputs['Height'])
    P = nd('ShaderNodeBsdfPrincipled'); link(col, P.inputs['Base Color']); link(rgh, P.inputs['Roughness']); P.inputs['Metallic'].default_value = metal; link(bp.outputs[0], P.inputs['Normal'])
    o = nd('ShaderNodeOutputMaterial'); link(P.outputs[0], o.inputs[0]); em = nd('ShaderNodeEmission')
    met = nd('ShaderNodeValue'); met.outputs[0].default_value = metal
    m['bake'] = 1; MATS[name] = m; BAKE[name] = (m, em, o, P, col, rgh, met.outputs[0])
BAKE = {}
paint('bone', '#dccba4', '#c2a878', '#f2e8cc', '#5c3c22', rough=0.62, scale=22, bump=0.45, edge=0.8)
paint('steel', '#8b9196', '#6a6e73', '#dfe3e6', '#3a2a22', rough=0.42, metal=0.45, scale=26, stretch=(1, 1, 3), bump=0.25, edge=1.0, rough_worn=0.25)
paint('wood', '#8a5530', '#5e3519', '#b98450', '#26140a', rough=0.7, scale=34, stretch=(1, 1, 0.18), bump=0.6)
paint('leather', '#6b3f24', '#4c2a17', '#a87848', '#1e110a', rough=0.62, scale=42, bump=0.5, edge=0.8)
paint('black', '#2b2523', '#1c1817', '#6a5c50', '#0c0908', rough=0.5, scale=40, bump=0.45, edge=0.7)
paint('canvas', '#8b7d4e', '#6e6439', '#b7a878', '#2c2614', rough=0.92, scale=16, bump=0.4, weave=150, edge=0.7)
paint('wool', '#3f6a78', '#2f5260', '#86a8ac', '#142026', rough=0.95, scale=30, bump=0.7, weave=90, edge=0.4)
paint('cloth', '#8e1f26', '#681319', '#b8504a', '#25060a', rough=0.9, scale=12, bump=0.35, weave=130, edge=0.7)
paint('fur', '#77593e', '#4c3624', '#b0916c', '#120c08', rough=0.95, scale=60, stretch=(1, 1, 0.5), bump=1.0, edge=0.8)
paint('brass', '#c8953a', '#a37226', '#f0d080', '#3a2208', rough=0.4, metal=0.4, scale=30, bump=0.25, edge=1.0)
paint('thread', '#b52a2e', '#8c1c22', '#d8605a', '#300a0c', rough=0.85, scale=80, bump=0.3)
paint('blood', '#7a080a', '#4c0405', '#a81a16', '#240203', rough=0.24, scale=30, bump=0.25, edge=0.4)

PIECES = {}
def piece(name, parts, most=MOST):
    parts = [p for p in parts if p]
    for p in parts:
        if 'blood' not in p.data.attributes: p.data.attributes.new('blood', 'FLOAT', 'POINT')
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts: p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1: bpy.ops.object.join()
    o = parts[0]; o.name = name; PIECES[name] = o; o.data.calc_loop_triangles(); n = len(o.data.loop_triangles)
    if n > most: use(o, 'DECIMATE', ratio=most / n)   # (eight apes can stand in a room)
    o.data.calc_loop_triangles(); print(name, len(o.data.loop_triangles), 'triangles'); return o
def bloody(o, f):
    a = o.data.attributes.new('blood', 'FLOAT', 'POINT')
    for i, v in enumerate(o.data.vertices): a.data[i].value = f(v.co)
    return o

# ---------- 1. the cleaver somebody left in your head ----------
def cleaver():
    top = headT.ray_cast(Vector((-0.045, E.y - 0.125, 1.3)), Vector((0, 0, -1)))[0]
    # its own frame: x along the blade to the handle, z up from the edge, y through its thickness
    M = Matrix.Translation(top) @ Matrix.Rotation(math.radians(-24), 4, 'Z') @ Matrix.Rotation(math.radians(7), 4, 'X') @ Matrix.Rotation(math.radians(-21), 4, 'Y')
    out = [(-0.088, 0.004), (-0.078, -0.034), (-0.03, -0.040), (0.03, -0.038), (0.086, -0.030), (0.092, 0.03), (0.096, 0.062), (0.088, 0.076), (0.02, 0.086), (-0.05, 0.088), (-0.084, 0.080), (-0.092, 0.06)]
    chip = [(0.012, -0.0392), (0.018, -0.031), (0.024, -0.0385)]
    out = out[:3] + chip + out[3:]
    bm = bmesh.new(); n = len(out); thick = lambda z: 0.0016 + 0.0062 * min(1, max(0, (z + 0.036) / 0.05))
    front = [bm.verts.new((x, -thick(z), z)) for x, z in out]; back = [bm.verts.new((x, thick(z), z)) for x, z in out]
    bm.faces.new(front); bm.faces.new(back[::-1])
    for i in range(n): bm.faces.new((front[i], back[i], back[(i + 1) % n], front[(i + 1) % n]))
    me = bpy.data.meshes.new('blade'); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    bl = bpy.data.objects.new('blade', me); bpy.context.collection.objects.link(bl); me.materials.append(MATS['steel'])
    hole = mesh('h', [(math.cos(a) * 0.011 - 0.066, y, math.sin(a) * 0.011 + 0.064) for y in (-0.03, 0.03) for a in np.linspace(0, 6.2832, 15)[:-1]], [tuple(range(14)), tuple(range(14, 28))] + [(i, (i + 1) % 14, 14 + (i + 1) % 14, 14 + i) for i in range(14)], 'steel')
    use(bl, 'BOOLEAN', operation='DIFFERENCE', object=hole, solver='EXACT'); bpy.data.objects.remove(hole)
    soft(bl, 0.0016, 2)
    for v in np.linspace(-0.03, 0.08, 6):   # (more points, for the blood)
        bm = bmesh.new(); bm.from_mesh(bl.data); bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, v), plane_no=(0, 0, 1)); bm.to_mesh(bl.data); bm.free()
    bloody(bl, lambda p: 1.15 - max(0, p.z + 0.004) * 17 + 0.25 * math.sin(p.x * 70))
    bolster = sdf('bol', lambda P: box(P, (0.099, 0, 0.045), (0.011, 0.010, 0.022), 0.006), (0.08, -0.02, 0.01), (0.12, 0.02, 0.08), 0.0025, 'steel', 160)
    def grip(P):
        q = P.copy(); t = np.clip((q[:, 0] - 0.105) / 0.135, 0, 1); q[:, 2] -= 0.045 - 0.012 * np.sin(t * 3.1); s = 1 + 0.16 * np.sin(t * 9.4 + 0.6) + 0.35 * np.clip(t - 0.82, 0, 1) * 5 * 0.35
        return egg(np.c_[np.maximum(np.abs(q[:, 0] - 0.172) - 0.058, 0), q[:, 1], q[:, 2]] / s[:, None], (0, 0, 0), (0.014, 0.0135, 0.0185))
    handle = sdf('grip', grip, (0.095, -0.025, 0.0), (0.26, 0.025, 0.075), 0.0028, 'wood', 620)
    rivets = [sdf('riv', lambda P, x=x: egg(P, (x, 0, 0.040 if x < .2 else .036), (0.0052, 0.0165, 0.0052)), (x - 0.01, -0.02, 0.026), (x + 0.01, 0.02, 0.052), 0.0018, 'brass', 90) for x in (0.13, 0.168, 0.206)]
    parts = [bl, bolster, handle, *rivets]
    for p in parts: p.data.transform(M)
    # the torn lips of the cut, lying on the skull along the blade
    lip = []
    for k in range(40):
        a = k / 40 * 2 * math.pi; p = M @ Vector((math.cos(a) * 0.092, math.sin(a) * (0.0145 + 0.004 * math.sin(k * 2.3)), 0)); d = Vector((0, 0, -1))
        h = headT.ray_cast(p + Vector((0, 0, 0.2)), d); lip.append((h[0] + h[1] * 0.001, h[1]))
    parts.append(sweep('lip', [p for p, _ in lip], 0.012, 0.011, 'blood', lambda i, p: lip[i][1], closed=True, round_=0.8, sides=6))
    # blood runs downhill over the real head, thinner as it goes, a drop at its end
    for x, y, far, r in [(-0.060, 0.013, 0.150, 0.0085), (-0.02, 0.013, 0.105, 0.0065), (0.022, 0.012, 0.165, 0.0075), (0.052, 0.012, 0.075, 0.0055), (-0.076, -0.012, 0.12, 0.007), (0.01, -0.012, 0.17, 0.0075), (0.05, -0.012, 0.10, 0.006)]:
        p = M @ Vector((x, y, 0)); side = M.to_3x3() @ Vector((0, math.copysign(1, y), 0)); p, nr = onto(headT, p); P = [(p, nr)]; vel = side.copy()
        for k in range(int(far / 0.006)):
            g = Vector((0, 0, -1)) + side * 0.35 * max(0, 1 - k / 12) + Vector((math.sin(k * 0.9 + x * 90), 0, 0)) * 0.12; g = g - nr * g.dot(nr); vel = (vel * 0.5 + g.normalized() * 0.5)
            p, nr = onto(headT, p + vel.normalized() * 0.006)
            if any((p - c).length < 0.052 for c in EYE): break   # (never over an eye)
            P.append((p, nr))
        n = len(P); w = lambda t, r=r: r * (1.25 - 0.75 * t) if t < 0.86 else r * (0.6 + 0.65 * math.sin((t - 0.86) / 0.14 * math.pi * 0.8))
        parts.append(sweep('drip', [q + m * 0.0012 for q, m in P], 2, 0.9, 'blood', lambda i, p, P=P: P[i][1], round_=0.9, scale=w, sides=6))
    return piece('COS_Cleaver', parts)

# ---------- 2. a crown of finger bones and teeth ----------
def crown():
    co, no = Vector((0, E.y - 0.14, 0.822)), Vector((0, -0.16, 1))
    loop, nrm = slice_hull(headB, co, no, 56, 0.0045); no.normalize()
    parts = [sweep('band', loop, 0.030, 0.007, 'leather', lambda i, p: nrm[i], closed=True)]
    for s in (-1, 1): parts.append(sweep('cord', [p + no * 0.0165 * s + q * 0.003 for p, q in zip(loop, nrm)], 0.0055, 0.0055, 'black', lambda i, p: nrm[i], closed=True, round_=0.9, sides=5))
    f = max(range(56), key=lambda i: loop[i].y); fr = loop[f]
    N = 14
    ring = even(loop, N * 8, True); st = min(range(N * 8), key=lambda i: (ring[i] - fr).length)
    for k in range(1, N):
        p = ring[(st + k * 8) % (N * 8)]; j = min(range(56), key=lambda i: (loop[i] - p).length); q = nrm[j]
        tall = 0.082 + 0.03 * (p.y - (E.y - 0.3)) / 0.3 + 0.012 * math.sin(k * 5.1); lean = q * 0.24 + Vector((math.sin(k * 3.7) * 0.12, 0, 0)); a = p + q * 0.009 - no * 0.018; d = (no + lean).normalized()
        if k % 2: parts.append(bone(f'b{k}', a, a + d * (tall + 0.012), 0.0088, tris=230))
        else: parts.append(fang(f'f{k}', a + no * 0.004, a + d * (tall + 0.004), 0.0118, bend=q * 0.012))
        side = q.cross(no).normalized()   # tied on with a cross of cord
        for s in (-1, 1): parts.append(sweep('tie', [p + side * 0.013 * s - no * 0.012 + q * 0.004, p + q * 0.0215 , p - side * 0.013 * s + no * 0.012 + q * 0.004], 0.0042, 0.0036, 'black', lambda i, p, q=q: q, round_=0.9, sides=5))
    # the little ape skull at the front
    def skull(P):
        P = P * np.array([1, 1, 1]); x = np.abs(P[:, 0]); Q = np.c_[x, P[:, 1], P[:, 2]]
        d = egg(Q, (0, -0.004, 0.012), (0.030, 0.026, 0.027)); d = join(0.010, d, egg(Q, (0, 0.012, -0.012), (0.019, 0.017, 0.017)), rod(Q, (0.004, 0.019, 0.006), (0.024, 0.012, 0.009), 0.0062), rod(Q, (0.024, 0.008, 0.004), (0.017, 0.013, -0.012), 0.0052))
        d = cut(0.003, d, egg(Q, (0.0118, 0.026, -0.0015), (0.0082, 0.014, 0.0078))); d = cut(0.002, d, rod(Q, (0, 0.03, -0.008), (0.003, 0.03, -0.0135), 0.0030))
        for t in (0.0032, 0.0092): d = join(0.0012, d, rod(Q, (t, 0.0250 - t * 0.45, -0.022), (t, 0.0245 - t * 0.45, -0.031 - (0.004 if t > .005 else 0)), 0.0029, 0.0018))
        return d
    sk = sdf('skull', skull, (-0.036, -0.034, -0.042), (0.036, 0.04, 0.044), 0.0015, 'bone', 1100, 1)
    sk.data.transform(Matrix.Translation(fr + Vector((0, 0.020, 0.012))) @ Matrix.Rotation(math.radians(6), 4, 'X') @ Matrix.Scale(1.18, 4)); parts.append(sk)
    return piece('COS_BoneCrown', parts)

# ---------- 3. the bone mask: a shell grown from your own face ----------
def mask():
    lo, hi, st = (-0.215, -0.02, 0.585), (0.215, 0.262, 0.865), 0.0052 if QUICK else 0.0040
    def f(P):
        d = np.full(len(P), 0.03); x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; k = y > -0.015
        h = signed(headT, P[k], 0.045)
        q = np.c_[x, y, z][k]; ex = (q[:, 0] - EX); ez = q[:, 2] - E.z
        brow = np.exp(-((ez - 0.055 - 0.10 * (q[:, 0] - 0.07)) / 0.017) ** 2) * np.clip(1.25 - q[:, 0] / 0.17, 0, 1) * 0.017          # heavy brows
        cheek = np.exp(-((ez + 0.058 - 0.25 * (q[:, 0] - 0.09)) / 0.016) ** 2) * np.exp(-((q[:, 0] - 0.105) / 0.05) ** 2) * 0.013   # cheekbones
        ridge = np.exp(-(q[:, 0] / 0.012) ** 2) * np.clip((ez - 0.02) / 0.05, 0, 1) * 0.006
        shell = np.abs(h - 0.0085 - (brow + cheek + ridge) / 2) - (0.0048 + (brow + cheek + ridge) / 2)
        # its outline from the front: over the brow, down past the eyes to a point on each cheek, open round the nose
        top = ez - (0.098 - 0.9 * np.maximum(q[:, 0] - 0.06, 0) ** 1.35); side = q[:, 0] - (0.166 + 0.12 * ez)
        low = -(ez + 0.083 - 0.30 * np.abs(q[:, 0] - 0.105)); nose = 0.036 + 0.18 * np.maximum(-ez - 0.02, 0) - q[:, 0]; nose = np.where(ez < -0.012, np.minimum(nose, -(ez + 0.012)), -(ez + 0.012))
        s = np.maximum(np.maximum(np.maximum(top, side), low), nose)
        s = s + 0.0022 * np.sin(q[:, 0] * 95 + ez * 60)
        c = 0.30; ax, az = ex * math.cos(c) + ez * math.sin(c) * -1, ex * math.sin(c) + ez * math.cos(c)
        hole = (np.sqrt((ax / 0.0505) ** 2 + (az / 0.0425) ** 2) - 1) * 0.042
        d[k] = cut(0.004, np.maximum(shell, s * 0.8), hole); return d
    o = sdf('mask', f, lo, hi, st, 'bone', 3000, 3); parts = [o]
    for s in (-1, 1):   # a fang hanging from each cheek, and a nail where the strap goes on
        for x, l in ((0.095, 0.034), (0.116, 0.025)):
            h = headT.ray_cast(Vector((s * x, 0.5, E.z - 0.072)), Vector((0, -1, 0))); p = h[0] + h[1] * 0.0075; parts.append(fang('t', p, p + Vector((0, 0.004, -l)), 0.0085, bend=(0, 0.006, 0)))
    # cracks scratched in: thin dark lines lying on the bone
    T = BVHTree.FromObject(o, bpy.context.evaluated_depsgraph_get())
    for pts in ([(0.052, 0.088), (0.046, 0.074), (0.055, 0.063), (0.049, 0.05)], [(-0.128, 0.02), (-0.118, 0.008), (-0.124, -0.008), (-0.113, -0.02), (-0.117, -0.032)], [(-0.02, 0.092), (-0.026, 0.080), (-0.019, 0.070)]):
        W = []
        for x, z, _ in even([Vector((a, b, 0)) for a, b in pts], 12):
            h = T.ray_cast(Vector((x, 0.5, E.z + z)), Vector((0, -1, 0)))
            if h[0]: W.append((h[0], h[1]))
        if len(W) > 3: parts.append(sweep('crack', [p for p, _ in W], 0.0034, 0.0012, 'black', lambda i, p, W=W: W[i][1], scale=lambda t: 1.1 - 0.8 * t, sides=6))
    loop, nrm = slice_hull(headB, Vector((0, 0.10, E.z + 0.052)), Vector((0, -0.17, 1)), 72, 0.004)   # the strap: only the part behind the mask
    keep = [i for i in range(72) if loop[i].y < 0.118]; i0 = next(i for i in keep if (i - 1) % 72 not in keep); keep = [(i0 + k) % 72 for k in range(len(keep))]
    parts.append(sweep('strap', [loop[i] for i in keep], 0.020, 0.0055, 'leather', lambda i, p: nrm[keep[i]]))
    for i in (keep[2], keep[-3]): parts.append(sdf('nail', lambda P: egg(P, (0, 0, 0), (0.0075, 0.0075, 0.0045)), (-0.01,) * 3, (0.01,) * 3, 0.002, 'brass', 90)); parts[-1].data.transform(Matrix.Translation(loop[i] + nrm[i] * 0.003) @ basis(nrm[i]))
    return piece('COS_BoneMask', parts)

# ---------- 4. the eye patch ----------
def patch():
    c = EYE[1]; rows, n = 9, 40; V = []; F = []
    def edge(a): return 0.053 * (1 + 0.10 * math.cos(2 * a) + 0.05 * math.sin(3 * a) - 0.05 * math.sin(a))   # a rounded shield
    rim = []
    for k in range(n):
        a = k / n * 2 * math.pi; x, z = c.x + math.cos(a) * edge(a), c.z + math.sin(a) * edge(a) * 0.98
        h = headT.ray_cast(Vector((x, 0.5, z)), Vector((0, -1, 0))); rim.append(Vector((x, h[0].y + 0.006, z)))
    ys = np.array([p.y for p in rim]); ys = np.maximum(ys, np.convolve(np.r_[ys[-3:], ys, ys[:3]], np.ones(7) / 7, 'valid')); 
    for p, y in zip(rim, ys): p.y = y
    mid = Vector((c.x + 0.002, c.y + eyeR + 0.013, c.z))
    for r in range(rows):
        t = r / (rows - 1); up = 1 - (1 - t) ** 2.1
        for p in rim: q = p.lerp(mid, t); q.y = p.y + (mid.y - p.y) * up; V.append(q)
    for r in range(rows - 2):
        for k in range(n): F.append((r * n + k, r * n + (k + 1) % n, (r + 1) * n + (k + 1) % n, (r + 1) * n + k))
    V = V[:(rows - 1) * n] + [mid]; F += [((rows - 2) * n + k, (rows - 2) * n + (k + 1) % n, len(V) - 1) for k in range(n)]
    o = mesh('patch', V, F, 'black')
    if o.data.polygons[-1].normal.y < 0: o.data.flip_normals()
    use(o, 'SOLIDIFY', thickness=0.005, offset=-1); o.data.shade_smooth(); parts = [o]
    parts.append(sweep('rim', [p + Vector((0, 0.001, 0)) for p in rim], 0.0095, 0.0075, 'leather', lambda i, p: Vector((0, 1, 0)), closed=True, round_=0.8))
    T = BVHTree.FromObject(o, bpy.context.evaluated_depsgraph_get())
    def at(x, z): h = T.ray_cast(Vector((c.x + x, 0.5, c.z + z)), Vector((0, -1, 0))); return h[0], h[1]
    for s in (-1, 1):   # a big X in thick red thread, and little stitches across it
        L_ = [at(t * 0.027 * s, t * 0.027) for t in np.linspace(-1, 1, 11)]
        parts.append(sweep('x', [p + m * 0.0012 for p, m in L_], 0.0062, 0.0048, 'thread', lambda i, p, L_=L_: L_[i][1], round_=0.9, sides=6))
        for t in (-0.8, -0.45, 0.45, 0.8): (a, m), (b, _) = at((t * 0.027 + 0.0055) * s, t * 0.027 - 0.0055), at((t * 0.027 - 0.0055) * s, t * 0.027 + 0.0055); parts.append(stitch(a, b, m, r=0.0018))
    for k in range(0, n, 2): a = rim[k].lerp(mid, 0.07); b = rim[k].lerp(mid, 0.17); (p, m), (q, _) = at(a.x - c.x, a.z - c.z), at(b.x - c.x, b.z - c.z); parts.append(stitch(p, q, m, 'wood', 0.0013))
    # the strap: up over the left brow, above the left ear, round the back and under the right ear
    A, B, D = c, Vector((-0.17, -0.03, 0.835)), Vector((0.20, -0.09, 0.615)); no = (B - A).cross(D - A).normalized(); no = no if no.z > 0 else -no
    loop, nrm = slice_hull(headB, A, no, 80, 0.004); keep = [i for i in range(80) if (loop[i] - Vector((c.x, loop[i].y, c.z))).length > 0.042 or loop[i].y < 0.02]
    i0 = next(i for i in keep if (i - 1) % 80 not in keep); keep = [(i0 + k) % 80 for k in range(len(keep))]
    parts.append(sweep('strap', [loop[i] for i in keep], 0.017, 0.005, 'leather', lambda i, p: nrm[keep[i]]))
    j = min(keep, key=lambda i: loop[i].y); R = Matrix.Translation(loop[j] + nrm[j] * 0.004) @ basis(nrm[j], loop[(j + 1) % 80] - loop[j])   # a buckle at the back
    b = sdf('buckle', lambda P: cut(0.001, box(P, (0, 0, 0), (0.017, 0.0145, 0.0028), 0.0025), box(P, (0, 0, 0), (0.0105, 0.008, 0.02), 0.002)), (-0.02, -0.02, -0.006), (0.02, 0.02, 0.006), 0.0017, 'brass', 260, 1); b.data.transform(R); parts.append(b)
    return piece('COS_EyePatch', parts)

# ---------- 5. the explorer's pack ----------
def back_at(x, z):
    h = bodyT.ray_cast(Vector((x, -0.8, z)), Vector((0, 1, 0))); return h[0].y if h[0] and h[0].y < 0 else None
def pack():
    zc, H, W, Dp = 0.385, 0.105, 0.115, 0.058; yb = min(y for y in (back_at(x, z) for x in (-0.06, 0, 0.06) for z in (0.3, 0.38, 0.46)) if y is not None); yc = yb - Dp - 0.002
    parts = []
    def bag(P, g=0.0):
        q = P - np.array((0, yc, zc)); s = 1 + 0.10 * np.clip(-q[:, 2] / H, -1, 1); return box(np.c_[q[:, 0] / s, q[:, 1] / s, q[:, 2]], (0, 0, 0), (W + g, Dp + g, H + g), 0.036) + lumps(P, 15, 0.007) + 0.003 * np.sin(q[:, 2] * 60 + q[:, 0] * 14)
    lo, hi = (-0.16, yc - 0.10, zc - 0.14), (0.16, yc + 0.085, zc + 0.14)
    parts.append(sdf('bag', bag, lo, hi, 0.006, 'canvas', 1100))
    def flap(P):   # the lid: over the top and down the front, its edge a bit crooked
        d = np.maximum(bag(P, 0.009), -bag(P, 0.001)); z = P[:, 2] - zc; edge = 0.012 + 0.016 * np.cos(P[:, 0] * 22) * -1 + 0.006 * np.sin(P[:, 0] * 40 + 1); edge = np.where(P[:, 1] > yc - 0.02, edge + (P[:, 1] - yc + 0.02) * 1.1, edge)
        return np.maximum(d, edge - z)
    parts.append(sdf('flap', flap, lo, hi, 0.0042, 'leather', 1300, 3))
    yf = yc - Dp - 0.008
    parts.append(sdf('pocket', lambda P: box(P, (0, yf + 0.004, zc - 0.058), (0.062, 0.022, 0.034), 0.016) + lumps(P, 24, 0.004, 5), (-0.08, yf - 0.03, zc - 0.11), (0.08, yf + 0.04, zc - 0.01), 0.005, 'canvas', 420))
    for x in (-0.056, 0.056):   # two straps with buckles hold the lid down
        P = [Vector((x, yf - 0.006, zc + 0.05)), Vector((x, yf - 0.011, zc + 0.01)), Vector((x, yf - 0.006 - (0.016 if abs(x) < .06 else 0), zc - 0.03)), Vector((x * 1.02, yf - 0.020, zc - 0.056)), Vector((x * 1.02, yf - 0.012, zc - 0.092))]
        parts.append(sweep('s', even(P, 9), 0.019, 0.0055, 'black', lambda i, p: Vector((0, -1, 0))))
        b = sdf('bk', lambda Q: cut(0.001, box(Q, (0, 0, 0), (0.0165, 0.0145, 0.0035), 0.003), box(Q, (0, 0, 0), (0.0105, 0.0085, 0.02), 0.002)), (-0.02, -0.02, -0.007), (0.02, 0.02, 0.007), 0.0019, 'brass', 240, 1); b.data.transform(Matrix.Translation((x, yf - 0.0215, zc - 0.036)) @ basis((0, -1, 0.2))); parts.append(b)
    # the bedroll underneath, tied with two straps, its spiral showing at the ends
    R0, yr, zr = 0.043, yc - 0.004, zc - H - 0.040; hl = 0.150
    def roll(P):
        q = P - np.array((0, yr, zr)); r = np.hypot(q[:, 1], q[:, 2]); a = np.arctan2(q[:, 2], q[:, 1]); pinch = 0.006 * sum(np.exp(-((q[:, 0] - s * 0.085) / 0.013) ** 2) for s in (-1, 1))
        d = np.maximum(r - R0 + pinch - 0.002 * np.sin(a * 5), np.abs(q[:, 0]) - hl); g = ((r / 0.0135 - a / 6.2832) % 1) - 0.5; return np.maximum(d, np.minimum(np.abs(q[:, 0]) - hl + 0.007 * (np.abs(g) < 0.16), 0.01))
    parts.append(sdf('roll', roll, (-hl - 0.01, yr - 0.056, zr - 0.056), (hl + 0.01, yr + 0.056, zr + 0.056), 0.0036, 'wool', 1500, 1))
    for s in (-1, 1): parts.append(sweep('rs', [Vector((s * 0.085, yr + math.cos(a) * (R0 - 0.001), zr + math.sin(a) * (R0 - 0.001))) for a in np.linspace(0, 6.2832, 21)[:-1]], 0.017, 0.006, 'black', lambda i, p: p - Vector((p.x, yr, zr)), closed=True))
    # a big bone sticks out of the top, a rope coil hangs on the side
    parts.append(bone('bn', (-0.050, yc + 0.012, zc + 0.05), (-0.125, yc - 0.012, zc + 0.205), 0.0145, tris=420))
    rope = [Vector((W + 0.024 + 0.006 * math.sin(k * 0.7), yc + math.cos(k / 14 * 6.2832) * (0.034 + 0.003 * math.sin(k)), zc - 0.028 + math.sin(k / 14 * 6.2832) * (0.05 + 0.003 * math.cos(k * 1.3)))) + Vector((0.0045 * (k // 14 - 1), 0, 0)) for k in range(42)]
    parts.append(sweep('rope', rope, 0.0105, 0.0105, 'canvas', lambda i, p: Vector((1, 0, 0)), round_=0.9, sides=6))
    parts.append(sweep('hook', [Vector((W + 0.003, yc, zc + 0.045)), Vector((W + 0.022, yc, zc + 0.034)), Vector((W + 0.037, yc, zc + 0.012)), Vector((W + 0.018, yc, zc + 0.002))], 0.014, 0.004, 'black', lambda i, p: Vector((0.7, 0, 0.7))))
    # shoulder straps: over the shoulders and back under the arms, along the body's own slice
    for s in (-1, 1):
        x = s * 0.118; W = []
        for z in np.linspace(0.27, 0.50, 12): W.append(bodyT.ray_cast(Vector((x, 0.6, z)), Vector((0, -1, 0))))
        for y in np.linspace(-0.02, -0.14, 6): W.append(bodyT.ray_cast(Vector((x, y, 0.62)), Vector((0, 0, -1))))
        for z in (0.515, 0.495, 0.475): W.append(bodyT.ray_cast(Vector((x * 0.92, -0.6, z)), Vector((0, 1, 0))))
        W = [(h[0], h[1]) for h in W if h[0]]
        P = [Vector((x * 1.25, 0.0, 0.262))] + [p for p, _ in W] + [Vector((x * 0.82, yc + 0.03, zc + 0.07))]
        for _ in range(2): P = [P[0]] + [(a + b * 2 + c) / 4 for a, b, c in zip(P, P[1:], P[2:])] + [P[-1]]
        P = even(P, 26); mid = Vector((x, -0.04, 0.40)); up = [Vector((0, p.y - mid.y, (p.z - mid.z) * 1.4)).normalized() for p in P]
        P = [max((p, onto(bodyT, p, 0)[0]), key=lambda q: q.dot(u)) + u * 0.005 for p, u in zip(P, up)]
        parts.append(sweep('sh', P, 0.030, 0.008, 'leather', lambda i, p, up=up: up[i]))
    return piece('COS_Pack', parts)

# ---------- 6. the torn cape ----------
def cape():
    # the collar's way: from the clasp on the chest over the shoulders and round the back of the neck
    way = [(0.0, 0.16, 0.445), (0.055, 0.12, 0.475), (0.115, 0.05, 0.535), (0.135, -0.05, 0.560), (0.10, -0.15, 0.545), (0.0, -0.20, 0.530)]
    way = [Vector((-x, y, z)) for x, y, z in way] + [Vector(p) for p in way[-2::-1]]
    from mathutils.geometry import interpolate_bezier
    P = [onto(bodyT, p, 0.012) for p in even(way, 40)]
    C = [p for p, _ in P]
    for _ in range(3): C = [C[0]] + [(a + b * 2 + c) / 4 for a, b, c in zip(C, C[1:], C[2:])] + [C[-1]]
    def fur(Q):
        d = np.full(len(Q), 9.0)
        for i in range(len(C) - 1): r = lambda k: 0.017 + 0.017 * math.sin(k / (len(C) - 1) * math.pi); d = np.minimum(d, rod(Q, C[i], C[i + 1], r(i), r(i + 1)))
        return d + lumps(Q, 55, 0.010, 3) + lumps(Q, 24, 0.006, 8)
    A = np.array(C); collar = sdf('fur', fur, A.min(0) - 0.045, A.max(0) + 0.045, 0.0058, 'fur', 1700, 1); parts = [collar]
    T = BVHTree.FromObject(collar, bpy.context.evaluated_depsgraph_get()); random.seed(11)
    for k in range(120):   # tufts, lying back and down
        i = random.uniform(1.5, len(C) - 2.5); c = C[int(i)].lerp(C[int(i) + 1], i % 1); d = Vector((random.gauss(0, 1), random.gauss(-0.3, 1), random.gauss(0.2, 0.8))).normalized(); h = T.ray_cast(c + d * 0.08, -d)
        if not h[0]: continue
        t = (d + Vector((0, -0.45, -0.75))).normalized(); l = random.uniform(0.020, 0.032)
        if (h[0].z > 0.575 and t.z > 0): continue
        parts.append(fang('tuft', h[0] - d * 0.006, h[0] + t * l, 0.0115, 'fur', n=3, sides=5))
    cl = (C[0] + C[-1]) / 2; h = bodyT.ray_cast(Vector((0, 0.6, cl.z - 0.004)), Vector((0, -1, 0)))   # the clasp: a claw across two rings
    y = max(h[0].y, cl.y) + 0.010
    parts.append(sweep('ring', [Vector((math.cos(a) * 0.021, y + 0.006, cl.z + math.sin(a) * 0.021)) for a in np.linspace(0, 6.2832, 19)[:-1]], 0.0085, 0.0085, 'brass', lambda i, p: Vector((0, 1, 0)), closed=True, round_=0.9, sides=6))
    parts.append(fang('claw', (-0.004, y + 0.012, cl.z - 0.014), (0.012, y + 0.006, cl.z - 0.076), 0.0115, bend=(-0.008, 0.006, 0), n=9))
    parts.append(sweep('tie', [Vector((-0.004, y + 0.007 + math.cos(a) * 0.012, cl.z - 0.019 + math.sin(a) * 0.009)) for a in np.linspace(0, 6.2832, 11)[:-1]], 0.008, 0.004, 'black', lambda i, p: p - Vector((-0.004, y + 0.007, cl.z - 0.019)), closed=True, sides=6))
    collar = piece('COS_Cape', parts, 2200)
    # the cloth: hangs from under the collar, wider and in deeper folds toward the hem
    nu, nv = 45, 17; top = even(C[6:-6], nu); V = []; hang = Vector((0, min(p.y for p in top) + 0.006, max(top[nu // 2].z, 0.5)))
    cols = []
    for i in range(nu):   # every thread: from the collar back over the shoulder, over its edge, then hanging free
        u = i / (nu - 1) * 2 - 1; a = top[i]; way = [a.copy()]
        xs = u * 0.150; edge = (back_at(max(-0.145, min(0.145, xs)), 0.50) or -0.17) - 0.012
        for t in np.linspace(0.15, 1, 8):
            p = Vector((a.x + (xs - a.x) * t, a.y + (edge - a.y) * t, 0)); h = bodyT.ray_cast(Vector((p.x, max(p.y, edge + 0.018), 0.62)), Vector((0, 0, -1)))
            p.z = min(way[-1].z + 0.004, max(h[0].z if h[0] else 0.5, 0.47) + 0.014 - 0.018 * max(0, t - 0.8) * 5); way.append(p)
        hem = 0.168 + 0.030 * abs(u) ** 2 + 0.016 * noise.noise(Vector((u * 3, 4, 0))) + 0.030 * max(0, math.sin(i * 1.9 + 2 * math.sin(i * 0.7))) ** 3; z0 = way[-1].z
        for t in np.linspace(0.1, 1, 12):
            z = z0 + (hem - z0) * t; x = xs + (u * 0.225 - xs) * t ** 0.7; yb = min(back_at(max(-0.145, min(0.145, x)), max(q, 0.24)) or -0.16 for q in (z, min(z0, z + 0.05))) - 0.012
            y = min(yb, way[-1].y + 0.004) - 0.0015 - (1 + math.cos(u * 15.5 + 0.7 * math.sin(u * 4))) * 0.010 * t ** 1.3 + 0.05 * max(0, abs(u) - 0.6) * t * 0.2; way.append(Vector((x, y, z)))
        cols.append(even(way, nv))
    for _ in range(2): cols = [cols[0]] + [[(p + q * 2 + r) / 4 if 0 < j < nv - 2 else q for j, (p, q, r) in enumerate(zip(A, B, D))] for A, B, D in zip(cols, cols[1:], cols[2:])] + [cols[-1]]
    V = [cols[i][j] for j in range(nv) for i in range(nu)]
    F = [(j * nu + i, j * nu + i + 1, (j + 1) * nu + i + 1, (j + 1) * nu + i) for j in range(nv - 1) for i in range(nu - 1)]
    drop = {(13, 11), (13, 12), (12, 11), (14, 12), (12, 31), (13, 31)}; F = [f for k, f in enumerate(F) if (k // (nu - 1), k % (nu - 1)) not in drop]   # two holes, moth or Bonegrin
    cloth = mesh('cloth', V, F, 'cloth'); use(cloth, 'SOLIDIFY', thickness=0.004, offset=0); cloth.data.shade_smooth()
    drape = piece('COS_Cape_cloth', [cloth], 1500)
    drape['pivot'] = tuple(hang); return collar

only = [a.split('=')[1].split(',') for a in args if a.startswith('--only=')]
for name, f in dict(cleaver=cleaver, crown=crown, mask=mask, patch=patch, pack=pack, cape=cape).items():
    if not only or name in only[0]: f()

# ---------- one set of pictures for all of them ----------
objs = list(PIECES.values())
for i, o in enumerate(objs): o.location.x = i * 3.0   # (apart, so they put no dirt on each other)
bpy.ops.object.select_all(action='DESELECT')
for o in objs: o.select_set(True)
bpy.context.view_layer.objects.active = objs[0]
for o in objs:
    while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
    o.data.uv_layers.new(name='UVMap')
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.0, correct_aspect=False); bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin_method='FRACTION', margin=3.0 / SIZE, rotate=True); bpy.ops.object.mode_set(mode='OBJECT')
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 4 if QUICK else 24; sc.render.bake.margin = 0; sc.render.bake.use_clear = True
def bake(kind):
    im = bpy.data.images.new(kind, SIZE, SIZE, alpha=True); im.generated_color = (0, 0, 0, 0); im.colorspace_settings.name = 'sRGB' if kind == 'color' else 'Non-Color'
    for m, em, out, P, col, rgh, met in BAKE.values():
        t = m.node_tree; n = t.nodes.new('ShaderNodeTexImage'); n.image = im; t.nodes.active = n
        for l in list(em.inputs[0].links): t.links.remove(l)
        if kind == 'normal': t.links.new(P.outputs[0], out.inputs[0])
        else: t.links.new({'color': col, 'rough': rgh, 'metal': met}[kind], em.inputs[0]); t.links.new(em.outputs[0], out.inputs[0])
    bpy.ops.object.bake(type='NORMAL' if kind == 'normal' else 'EMIT'); return im
img = {k: bake(k) for k in ('color', 'rough', 'metal', 'normal')}
px = lambda im: np.array(im.pixels[:], np.float32).reshape(SIZE, SIZE, 4)
# (Blender's own margin paints one piece's edges over the next piece: the empty pixels take the nearest painted one here)
for im in img.values():
    A = px(im); near = distance_transform_edt(A[..., 3] < 0.5, return_distances=False, return_indices=True); A = A[near[0], near[1]]; A[..., 3] = 1; im.pixels = A.ravel()
orm = np.ones((SIZE, SIZE, 4), np.float32); orm[..., 1] = px(img['rough'])[..., 0]; orm[..., 2] = px(img['metal'])[..., 0]
rm = bpy.data.images.new('rm', SIZE, SIZE); rm.colorspace_settings.name = 'Non-Color'; rm.pixels = orm.ravel(); 
for im in (img['color'], img['normal'], rm): im.name = 'more_' + im.name; im.pack()
M = bpy.data.materials.new('MAT_MoreCosmetics'); M.use_nodes = True; t = M.node_tree; P = t.nodes['Principled BSDF']
def tex(im): n = t.nodes.new('ShaderNodeTexImage'); n.image = im; return n
t.links.new(tex(img['color']).outputs[0], P.inputs['Base Color'])
s = t.nodes.new('ShaderNodeSeparateColor'); t.links.new(tex(rm).outputs[0], s.inputs[0]); t.links.new(s.outputs[1], P.inputs['Roughness']); t.links.new(s.outputs[2], P.inputs['Metallic'])
nm = t.nodes.new('ShaderNodeNormalMap'); t.links.new(tex(img['normal']).outputs[0], nm.inputs['Color']); t.links.new(nm.outputs[0], P.inputs['Normal'])
total = 0
for o in objs:
    o.location = (0, 0, 0); o.data.materials.clear(); o.data.materials.append(M)
    for p in o.data.polygons: p.material_index = 0
    for a in ('blood',): 
        if a in o.data.attributes: o.data.attributes.remove(o.data.attributes[a])
    o.data.transform(Matrix.Scale(1 / K, 4) @ Matrix.Translation(-E)); o.data.calc_loop_triangles(); total += len(o.data.loop_triangles)
if 'COS_Cape' in PIECES:
    d, c = PIECES['COS_Cape_cloth'], PIECES['COS_Cape']; v = (Vector(d['pivot']) - E) / K; d.data.transform(Matrix.Translation(-v)); d.location = v; d.parent = c; del d['pivot']
print('in all', total, 'triangles')
if BLEND: bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(BLEND))
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=88, export_attributes=False)
print(OUT, os.path.getsize(OUT) // 1024, 'KB')

#!/usr/bin/env python3
"""Organs that look like organs: rounder shapes and one painted picture for all of them.

Takes the organs of build_organs.py / build_dummy_shady.py (assets/ape-organs.glb: shapes only, flat colours) and
  - smooths them, puts discs between the vertebrae and builds a folded brain and cerebellum in place of the atlas' ones,
  - unwraps everything into one square,
  - paints that square from the shapes themselves, point by point in space, so nothing breaks at a seam: lobules of the
    lung, the speckle and veins of the liver, vessels that branch over stomach, bowel and brain from where they come in,
    fat along the bowel, gristle rings of the windpipe, spongy bone in the cut spine, grey and white matter.

  python3 detail_organs.py <organs in.glb> [out dir] [size of the picture, 2048]
writes ape-organs.glb (uv of the picture), organs.webp (colour), organs-n.webp (red, green: how the surface leans, blue: how wet).
gore/meat.js draws them. Keep the shapes it starts from: tools/blender/organs-plain.glb.
"""
import sys, time
from pathlib import Path
import bpy
import bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[2]
SRC = sys.argv[1] if len(sys.argv) > 1 else str(Path(__file__).parent / 'organs-plain.glb')
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / '03-ape-gore-playground/assets'
SIZE = int(sys.argv[3]) if len(sys.argv) > 3 else 2048
T0 = time.time()
R = np.random.default_rng(4)
say = lambda *a: print(f'{time.time() - T0:6.1f}s', *a, flush=True)
# (everything below is in the glTF's own frame: y up, the ape faces -z, left is -x; m)
to_bl = lambda P: np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1)

# ---------- noise and cells, anywhere in space ----------
def _hash(i, j, k, s=0):
    h = (i * 73856093) ^ (j * 19349663) ^ (k * 83492791) ^ (s * 2654435761)
    h = (h ^ (h >> 13)) * 1274126177
    h = h ^ (h >> 16)
    return ((h & 0xFFFFFF).astype(np.float32)) / 0xFFFFFF
def noise(P, f, s=0):
    """Smooth lumps, -1 .. 1; f per metre."""
    Q = P * f + 1000.0
    I = np.floor(Q).astype(np.int64); F = (Q - I).astype(np.float32); F = F * F * (3 - 2 * F)
    out = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = (F[:, 0] if a else 1 - F[:, 0]) * (F[:, 1] if b else 1 - F[:, 1]) * (F[:, 2] if c else 1 - F[:, 2])
                out = out + w * _hash(I[:, 0] + a, I[:, 1] + b, I[:, 2] + c, s)
    return out * 2 - 1
def fbm(P, f, n=3, s=0):
    return sum(noise(P, f * 2.03 ** i, s + i * 7) * 0.5 ** i for i in range(n)) / (2 - 0.5 ** (n - 1))
def cells(P, f, s=0):
    """Nearest and second nearest of points strewn f to the metre, and which one: (d1, d2, id 0..1), in cells."""
    Q = P * f + 1000.0
    I = np.floor(Q).astype(np.int64)
    d1 = np.full(len(P), 9.0, np.float32); d2 = d1.copy(); who = np.zeros(len(P), np.float32)
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            for c in (-1, 0, 1):
                C = I + [a, b, c]
                j = [_hash(C[:, 0], C[:, 1], C[:, 2], s + k) * 0.8 + 0.1 for k in range(3)]
                d = np.sqrt(sum((C[:, k] + j[k] - Q[:, k]) ** 2 for k in range(3))).astype(np.float32)
                n1 = d < d1
                d2 = np.where(n1, d1, np.minimum(d2, d)); who = np.where(n1, j[0] * 1.25 - 0.125, who); d1 = np.where(n1, d, d1)
    return d1, d2, who
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def mix(a, b, t):
    t = np.asarray(t, np.float32)
    return a + (np.asarray(b, np.float32) - a) * (t[:, None] if np.ndim(t) else t)

# ---------- shapes ----------
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
parts = []   # name, organ, bmesh pieces: (V, F, cut?)

def grab(ob):
    """An object's outside, its corners joined, and where the middle cut opened it."""
    bm = bmesh.new(); bm.from_mesh(ob.data); bm.transform(ob.matrix_world)
    cutm = [i for i, m in enumerate(ob.data.materials) if m.name.split('.')[0].endswith('_Cut')]
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in cutm], context='FACES')
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    # every open edge is either the middle cut (made flat) or a hole in the atlas (closed)
    left, holes = {v for e in bm.edges if e.is_boundary for v in e.verts}, []
    while left:
        ring, todo = [], [left.pop()]
        while todo:
            v = todo.pop(); ring.append(v)
            for e in v.link_edges:
                o = e.other_vert(v)
                if e.is_boundary and o in left: left.discard(o); todo.append(o)
        if cutm and np.mean([abs(v.co.x) < 2e-3 for v in ring]) > 0.5:
            for v in ring: v.co.x = 0
        else: holes += [e for e in {e for v in ring for e in v.link_edges} if e.is_boundary]
    if holes: bmesh.ops.holes_fill(bm, edges=holes, sides=0); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    return bm, bool(cutm)

def smooth(bm, levels, count, iron=0):
    """Rounder: subdivide, then thin out again to `count` triangles; what lies in the middle cut stays in it."""
    me = bpy.data.meshes.new('t'); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new('t', me); bpy.context.scene.collection.objects.link(ob)
    if iron:
        m = ob.modifiers.new('i', 'LAPLACIANSMOOTH'); m.iterations = iron; m.lambda_factor = 0.15; m.lambda_border = 0; m.use_volume_preserve = True
    if levels:
        m = ob.modifiers.new('s', 'SUBSURF'); m.levels = levels; m.boundary_smooth = 'ALL'
        m = ob.modifiers.new('t', 'TRIANGULATE')
    has = len(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh().loop_triangles)
    if 0 < count < has:
        m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = count / has; m.use_collapse_triangulate = True
    e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    out = bmesh.new(); out.from_mesh(e.to_mesh())
    bpy.data.objects.remove(ob)
    bmesh.ops.triangulate(out, faces=[f for f in out.faces if len(f.verts) > 3])
    return out

def arrays(bm):
    bm.verts.ensure_lookup_table(); bm.verts.index_update()
    V = np.array([v.co for v in bm.verts], np.float64); F = np.array([[v.index for v in f.verts] for f in bm.faces], np.int64)
    return np.stack([V[:, 0], V[:, 2], -V[:, 1]], 1), F

def close(bm):
    """The faces of the middle cut: (V, F) of them, and the edge of `bm` flat in it."""
    edge = [e for e in bm.edges if e.is_boundary and max(abs(e.verts[0].co.x), abs(e.verts[1].co.x)) < 4e-3]
    for e in edge:
        for v in e.verts: v.co.x = 0
    if not edge: return None
    b2 = bmesh.new(); m = {}
    for e in edge:
        for v in e.verts:
            if v not in m: m[v] = b2.verts.new(v.co)
    for e in edge: b2.edges.new((m[e.verts[0]], m[e.verts[1]]))
    bmesh.ops.holes_fill(b2, edges=b2.edges, sides=0)
    left = [e for e in b2.edges if not e.link_faces]
    if left: bmesh.ops.triangle_fill(b2, edges=left, use_beauty=True)
    if not b2.faces: return None
    bmesh.ops.triangulate(b2, faces=b2.faces, ngon_method='BEAUTY')
    return arrays(b2)

HOW = {   # times subdivided, thinned to so many triangles, ironed
    'lung': (1, 2000, 2), 'liver_L': (1, 1150, 2), 'liver_R': (1, 2000, 2), 'stomach_L': (1, 1700, 2), 'stomach_R': (1, 440, 2), 'kidney': (1, 840, 0), 'spleen': (1, 760, 0), 'gallbladder': (1, 400, 0),
    'bladder': (1, 540, 1), 'colon': (1, 2000, 0), 'small_intestine': (1, 2400, 0), 'duodenum': (1, 520, 0), 'pancreas': (1, 860, 0), 'trachea': (1, 960, 0),
    'cartilage': (1, 700, 0), 'ribs': (1, 2640, 0), 'sternum': (1, 520, 1), 'heart': (0, 0, 0), 'brainstem': (1, 520, 0),
}
MIRROR = {'ORG_brain_r_R': 'ORG_brain_l_L', 'ORG_cerebellum_R': 'ORG_cerebellum_L', 'ORG_ribs_r_R': 'ORG_ribs_l_L', 'ORG_cartilage_r_R': 'ORG_cartilage_l_L', 'ORG_spine_R': 'ORG_spine_L'}   # the right one is the left one mirrored
MAT = {}
box = {}
for ob in sorted([o for o in bpy.context.scene.objects if o.type == 'MESH' and o.name.startswith('ORG_')], key=lambda o: o.name):
    name = ob.name; organ = name[4:-2]; kind = next((k for k in HOW if name[4:].startswith(k)), None)
    MAT[organ] = [m.name.split('.')[0] for m in ob.data.materials][0]
    bm, had = grab(ob)
    if organ.startswith('brain_') or organ == 'cerebellum':
        V, _ = arrays(bm); box[name] = (V.min(0), V.max(0)); continue
    if name in MIRROR or organ == 'spine': continue
    if kind == 'heart':
        parts.append([name, organ, *arrays(bm), False]); continue    # (gore/heart.js makes its own; this is only where it sits)
    b = smooth(bm, *HOW[kind])
    c = close(b) if had else None
    parts.append([name, organ, *arrays(b), False])
    if c is not None:
        if organ == 'brainstem': c[0][:, 0] = 0.0016 if name.endswith('R') else -0.0016
        parts.append([name, organ, *c, True])

def facing(V, F, want):   # triangles turned so they face `want`
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    s = np.sign((n * want).sum(1).sum()); return F if s > 0 else F[:, ::-1]
# ---------- the spine: vertebrae with their arches, discs between them, the cord behind ----------
# read off the atlas' own spine from the side (px of that drawing): each body back-top, front-top, front-bottom, back-bottom; the spine process' base and tip
SP = [((284, 1186, 360, 1212, 353, 1277, 272, 1236), (229, 1218, 190, 1220)), ((286, 1114, 370, 1124, 367, 1189, 288, 1174), (240, 1145, 188, 1168)), ((283, 1043, 367, 1042, 369, 1107, 290, 1103), (246, 1085, 180, 1118)),
      ((272, 972, 352, 963, 362, 1026, 281, 1030), (235, 1018, 174, 1046)), ((254, 904, 343, 885, 351, 943, 273, 959), (222, 950, 154, 990)), ((237, 832, 325, 813, 329, 872, 251, 888), (196, 886, 138, 918)),
      ((215, 765, 302, 746, 313, 797, 226, 818), (176, 815, 114, 850)), ((198, 697, 275, 682, 293, 731, 207, 750), (155, 740, 96, 796)), ((185, 632, 262, 620, 274, 667, 195, 686), (142, 670, 90, 726)),
      ((178, 571, 248, 560, 260, 605, 186, 619), (133, 602, 83, 660)), ((170, 508, 236, 504, 245, 545, 175, 554), (127, 536, 88, 598)), ((165, 446, 227, 448, 233, 490, 170, 491), (123, 470, 82, 544)),
      ((160, 387, 211, 393, 220, 436, 166, 430), (120, 404, 78, 464)), ((150, 337, 207, 340, 210, 382, 152, 372), (108, 342, 58, 386)), ((165, 288, 219, 298, 208, 334, 151, 326), (106, 290, 34, 330)),
      ((190, 243, 240, 262, 221, 291, 169, 278), (132, 243, 32, 272)), ((222, 208, 268, 233, 243, 257, 193, 237), (166, 206, 34, 228)), ((258, 183, 303, 208, 272, 230, 226, 205), (200, 176, 46, 192)),
      ((296, 162, 338, 184, 306, 206, 262, 181), (236, 150, 82, 163)), ((334, 136, 390, 150, 342, 181, 301, 159), (262, 122, 120, 142)), ((360, 104, 416, 116, 402, 142, 337, 133), (262, 98, 158, 116)), ((357, 36, 444, 42, 432, 99, 361, 100), (254, 62, 156, 84))]
px3 = lambda x, y, s=0.0: np.array([s, 0.054858 + (1480 - y) / 2974.6, 0.176587 - (x - 30) / 2974.6])
def loft(path, half, up=None, n=12, power=1.0):
    """A closed tube through `path`, `half` = (sideways, upwards) at every point."""
    P = np.array(path, float); H = np.array(half, float); T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]
    U = np.tile(np.array(up if up is not None else [0, 1, 0], float), (len(P), 1)); U -= T * (U * T).sum(1)[:, None]; U /= np.linalg.norm(U, axis=1)[:, None]; S = np.cross(U, T)
    a = np.arange(n) / n * 2 * np.pi; c, s = np.cos(a), np.sin(a); c, s = np.sign(c) * np.abs(c) ** power, np.sign(s) * np.abs(s) ** power
    V = (P[:, None] + S[:, None] * (H[:, 0, None] * c)[..., None] + U[:, None] * (H[:, 1, None] * s)[..., None]).reshape(-1, 3); k = len(P); F = []
    for i in range(k - 1):
        for j in range(n): a_, b_ = i * n + j, i * n + (j + 1) % n; F += [(a_, b_, a_ + n), (b_, b_ + n, a_ + n)]
    V = np.concatenate([V, P[[0, -1]]]); m = k * n
    F += [(m, (j + 1) % n, j) for j in range(n)] + [(m + 1, (k - 1) * n + j, (k - 1) * n + (j + 1) % n) for j in range(n)]
    return V, np.array(F)
def curve(P, n):   # an even, rounded way through points
    P = np.array(P, float); t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; u = np.linspace(0, t[-1], n)
    from scipy.interpolate import PchipInterpolator
    return PchipInterpolator(t, P)(u)
def drum(o, up, fr, h, hw, hd, prof, n=20, flat=0.25):
    """A round body: o centre, up/fr its axes, prof = (height -1..1, width) from bottom to top."""
    a = np.arange(n) / n * 2 * np.pi; x, z = np.sin(a), np.cos(a); z = np.where(z < 0, z * (1 - flat * (1 - np.abs(x)) ** 0.6), z); V = []
    for y, k in prof: V.append(o + up * (y * h) + np.outer(x * hw * k, [1, 0, 0]) + np.outer(z * hd * k, fr))
    V = np.concatenate(V + [[o + up * prof[0][0] * h, o + up * prof[-1][0] * h]]); F = []; k = len(prof)
    for i in range(k - 1):
        for j in range(n): p, q = i * n + j, i * n + (j + 1) % n; F += [(p, q, p + n), (q, q + n, p + n)]
    F += [(k * n, (j + 1) % n, j) for j in range(n)] + [(k * n + 1, (k - 1) * n + j, (k - 1) * n + (j + 1) % n) for j in range(n)]
    return V, np.array(F)
def fuse(shapes, voxel, count, iron=3):
    """Everything that touches grown together into one skin, cut through the middle: the left half of it."""
    vs, fs, o = [], [], 0
    for V, F in shapes: vs.append(V); fs.append(F + o); o += len(V)
    me = bpy.data.meshes.new('t'); me.from_pydata(to_bl(np.concatenate(vs)).tolist(), [], np.concatenate(fs).tolist()); me.update()
    ob = bpy.data.objects.new('t', me); bpy.context.scene.collection.objects.link(ob)
    b = bmesh.new(); b.from_mesh(me); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(me); b.free()
    m = ob.modifiers.new('r', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = voxel; m.adaptivity = 0
    m = ob.modifiers.new('s', 'SMOOTH'); m.factor = 0.5; m.iterations = iron
    e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); b = bmesh.new(); b.from_mesh(e.to_mesh()); bpy.data.objects.remove(ob)
    bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], dist=1e-5, plane_co=(0, 0, 0), plane_no=(1, 0, 0), clear_outer=True)
    return smooth(b, 0, count)
bones, soft = [], []
frames = []
for i, (q, (bx, by, tx, ty)) in enumerate(SP):
    bt, ft, fb, bb = (px3(q[k], q[k + 1]) for k in (0, 2, 4, 6))
    o = (bt + ft + fb + bb) / 4; up = (bt + ft - fb - bb) / 2; h = np.linalg.norm(up) / 2; up /= 2 * h; fr = (ft + fb - bt - bb) / 2; hd = np.linalg.norm(fr) / 2; fr -= up * (fr @ up); fr /= np.linalg.norm(fr)
    if i < 21: h *= 1.02
    hw = min(0.0158, hd * 1.22); frames.append((o, up, fr, h, hw, hd)); neck = i > 16
    bones.append(drum(o, up, fr, h, hw, hd, [(-1, .8), (-.98, .97), (-.86, 1.03), (-.5, .93), (0, .88), (.5, .93), (.86, 1.03), (.98, .97), (1, .8)]))
    base, tip = px3(bx, by), px3(tx, ty); L = np.linalg.norm(tip - base)
    for s in (-1, 1):
        X = np.array([s, 0, 0]); ped = o - fr * hd * 0.8 + up * h * 0.3 + X * hw * 0.62; back = base + X * 0.0005
        side = (ped * 0.45 + base * 0.55) + X * hw * 0.42 + up * h * 0.1
        side[0] = s * max(abs(side[0]), 0.0085)
        bones.append(loft(curve([ped, side, side * 0.45 + back * 0.55 + X * 0.002, back], 9), np.stack([np.linspace(0.0032, 0.0024, 9), np.interp(np.linspace(0, 1, 9), [0, .4, 1], [h * .42, h * .62, h * .52])], 1), up, 10))   # the arch round the cord
        reach = (0.013 if neck else 0.017 if i > 4 else 0.021); out = side + X * reach - fr * (0.003 if i < 5 else 0.0075) + up * (0.0 if i < 5 else 0.002)
        bones.append(loft(curve([side - X * 0.002, side + (out - side) * 0.5 + up * 0.0006, out], 7), np.stack([np.interp(np.linspace(0, 1, 7), [0, .6, .9, 1], [.0036, .0026, .0034, .002]), np.interp(np.linspace(0, 1, 7), [0, .6, .9, 1], [.0040, .0028, .0038, .002])], 1), up, 9))   # to the side
        for d in (-1, 1): bones.append(loft([side + up * d * h * 0.2 - fr * 0.001, side + up * d * h * 0.7 - fr * 0.0022, side + up * d * h * 1.12 - fr * 0.0026], [(.0034, .0030), (.0036, .0028), (.0020, .0016)], fr, 8))   # where it meets the next one
    q_ = np.linspace(0, 1, 7); g = curve([base + (base - tip) / L * 0.002, base + (tip - base) * 0.5 + up * 0.0012, tip], 7)
    bones.append(loft(g, np.stack([np.interp(q_, [0, .5, .88, 1], [.0034, .0022, .0036, .0016]), np.interp(q_, [0, .5, .88, 1], [h * .55, h * .42, h * .46, h * .2])], 1), up, 10))        # the ridge down the back
# the sacrum and tail: a bent shield
sac = [(275, 1262, 340, 1299, .044), (252, 1292, 318, 1322, .050), (230, 1318, 274, 1340, .046), (212, 1342, 238, 1358, .037), (195, 1368, 212, 1378, .029), (178, 1392, 196, 1398, .020), (172, 1430, 188, 1432, .0085), (164, 1476, 180, 1478, .0045)]
for s in (0,):
    pts = [(px3(a, b) + px3(c, d)) / 2 for a, b, c, d, _ in sac]; hf = [(w, max(0.0035, np.linalg.norm(px3(a, b) - px3(c, d)) / 2 * 0.86)) for a, b, c, d, w in sac]
    g = curve(pts, 16); u = np.linspace(0, 1, 16); u0 = np.linspace(0, 1, len(sac)); hf = np.array(hf); bones.append(loft(g, np.stack([np.interp(u, u0, hf[:, 0]), np.interp(u, u0, hf[:, 1])], 1), [0, -0.35, -1.0], 26, 1.25))
    for x, y in ((214, 1288), (200, 1314), (184, 1342), (168, 1374)): bones.append(loft([px3(x + 22, y - 2), px3(x + 4, y + 2), px3(x - 8, y + 12)], [(.004, .006), (.0032, .0055), (.0015, .002)], [0, 1, 0], 8))
b = fuse(bones, 0.00115, 5200); c = close(b); V, F = arrays(b)
parts.append(['ORG_spine_L', 'spine', V, F, False]); parts.append(['ORG_spine_L', 'spine', *c, True]); say('spine', len(F), '+ cut', len(c[1]))
# discs
fr0 = frames + []
low = (px3(275, 1262) + px3(340, 1299)) / 2
for k in range(len(frames)):
    o1, u1, f1, h1, w1, d1 = frames[k]
    if k: o0, u0_, f0, h0, w0, d0 = frames[k - 1]; a = o0 + u0_ * h0
    else: u0_ = np.array([0, 0.87, -0.49]); f0 = np.array([0, -0.49, -0.87]); a = low - u0_ * 0.0005; w0, d0 = w1, d1
    e = o1 - u1 * h1; mid = (a + e) / 2; u = e - a; t = max(np.linalg.norm(u), 0.0022) / 2 + 0.0009; ax = u0_ + u1; ax /= np.linalg.norm(ax); f = f0 + f1; f -= ax * (f @ ax); f /= np.linalg.norm(f)
    V, F = drum(mid, ax, f, t, (w0 + w1) / 2, (d0 + d1) / 2, [(-1, .9), (-.7, .985), (0, 1.025), (.7, .985), (1, .9)], 24)
    keep = np.all(V[F][:, :, 0] <= 1e-9, axis=1); F = F[keep & (np.arange(len(F)) < 24 * 4 * 2)]     # (its ends lie inside the bones)
    parts.append(['ORG_spine_L', 'disc', V, facing(V, F, V[F[:, 0]] - mid), False])
    mv = np.nonzero(np.abs(V[:-2, 0]) < 1e-6)[0]; P = V[mv]; g = P - mid; an = np.arctan2(g @ ax, g @ f); P = P[np.argsort(an)]; C = np.concatenate([[mid], P]) - [0.0005, 0, 0]; m = len(P)      # (a hair further in than the bones it touches)
    parts.append(['ORG_spine_L', 'disc', C, facing(C, np.array([(0, 1 + j, 1 + (j + 1) % m) for j in range(m)]), np.array([1.0, 0, 0])), True])
# the cord, and the nerves that leave it between the arches
line = [o - f * d - f * 0.0052 for o, u, f, h, w, d in frames]; line = curve(line[1:][::1], 60)
V, F = loft(line, np.stack([np.interp(np.linspace(0, 1, 60), [0, .06, .8, 1], [.0012, .0036, .0044, .0048])] * 2, 1), [0, 0, 1.0], 12)
F = F[np.all(V[F][:, :, 0] <= 1e-9, axis=1)]; parts.append(['ORG_spine_L', 'cord', V, facing(V, F, np.array([-1.0, 0, 0])), False])
k = [j for j in range(12) if abs(V[12 * 5 + j, 0]) < 1e-6]; E_ = np.concatenate([V[[i * 12 + k[0] for i in range(60)]], V[[i * 12 + k[1] for i in range(60)]]]); F = np.array([t for i in range(59) for t in ((i, i + 1, 60 + i), (i + 1, 61 + i, 60 + i))]); parts.append(['ORG_spine_L', 'cord', E_, facing(E_, F, np.array([1.0, 0, 0])), True])
say('discs, cord')

# the brain: a half egg, its folds a maze of even width (a pattern that settles by itself in a block of space)
def maze(n, wide, seed, turns=26):
    a = np.random.default_rng(seed).normal(size=(n, n, n)).astype(np.float32)
    for _ in range(turns):
        a = gaussian_filter(a, wide * 0.23, mode='wrap') - gaussian_filter(a, wide * 0.39, mode='wrap')
        a = np.tanh(a / a.std() * 1.5)
    a = gaussian_filter(a, 0.7, mode='wrap')
    return a / np.abs(a).max()
class Maze:
    def __init__(s, n, wide, seed, size): s.a = maze(n, wide, seed); s.n = n; s.k = n / size
    def __call__(s, P, scale=(1, 1, 1)):
        Q = P * s.k * np.array(scale); I = np.floor(Q).astype(np.int64); F = (Q - I).astype(np.float32); out = 0
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1):
                    w = (F[:, 0] if a else 1 - F[:, 0]) * (F[:, 1] if b else 1 - F[:, 1]) * (F[:, 2] if c else 1 - F[:, 2])
                    out = out + w * s.a[(I[:, 0] + a) % s.n, (I[:, 1] + b) % s.n, (I[:, 2] + c) % s.n]
        return out
FOLD = Maze(128, 9, 3, 0.30)
leaf = lambda P: np.sin(P[:, 1] * 760 + 4.5 * noise(P, 26, 3) + P[:, 2] * 130)     # the cerebellum's fine leaves
fold_of = lambda P, lobe: FOLD(P) if lobe == 'cerebrum' else 0.45 * leaf(P)
say('folds')
HALF = {}
def half_brain(lobe, lo, hi):
    """The left half (x < 0) in the box the atlas gave it: outside, and the flat face of the middle."""
    c = (lo + hi) / 2; rx, ry, rz = hi[0] - lo[0], (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2
    NT, NP = (54, 190) if lobe == 'cerebrum' else (30, 110)
    def shape(y, z):
        return (np.where(y < 0, y * 0.78, y), z * (1 - 0.08 * np.maximum(0, -y)))
    V, F = [], []
    for i in range(NT + 1):
        t = (i / NT) ** 0.9 * np.pi / 2; ph = np.arange(NP) / NP * 2 * np.pi
        y, z = shape(np.sin(t) * np.cos(ph), np.sin(t) * np.sin(ph))
        V.append(np.stack([np.full(NP, -rx * np.cos(t)), c[1] + ry * y, c[2] - rz * z], 1))
    V = np.concatenate(V)
    for i in range(NT):
        for j in range(NP):
            a, b = i * NP + j, i * NP + (j + 1) % NP
            F += [(a, b, a + NP), (b, b + NP, a + NP)]
    F = np.array(F)
    N = (V - [0, c[1], c[2]]) / np.array([rx, ry, rz]) ** 2; N /= np.linalg.norm(N, axis=1)[:, None] + 1e-9
    f = np.abs(fold_of(V, lobe)); up = step(0.02, 0.34, f)
    V = V + N * ((up - 0.62) * (0.0062 if lobe == 'cerebrum' else 0.0026))[:, None]
    V[np.arange(NT * NP, (NT + 1) * NP), 0] = 0
    b = bmesh.new(); vs = [b.verts.new(p) for p in to_bl(V)]; [b.faces.new([vs[i] for i in t]) for t in facing(V, F, V[F[:, 0]] - c)[NP:]]
    bmesh.ops.contextual_create(b, geom=vs[NP:2 * NP]); bmesh.ops.delete(b, geom=[v for v in b.verts if not v.link_faces], context='VERTS'); bmesh.ops.triangulate(b, faces=[f for f in b.faces if len(f.verts) > 3])
    b = smooth(b, 0, 4700 if lobe == 'cerebrum' else 1150); C = close(b)          # (thinned out evenly: no rings, no pole)
    return *arrays(b), *C
for lobe, nm in (('cerebrum', 'brain_l_L'), ('cerebellum', 'cerebellum_L')):
    lo, hi = box[f'ORG_{nm}']; lo2, hi2 = box['ORG_brain_r_R' if lobe == 'cerebrum' else 'ORG_cerebellum_R']
    lo, hi = np.minimum(lo, [-hi2[0], lo2[1], lo2[2]]), np.maximum(hi, [-lo2[0], hi2[1], hi2[2]]); hi[0] = 0
    V, F, C, G = half_brain(lobe, lo, hi)
    HALF[lobe] = (lo, hi)
    F = facing(V, F, V[F[:, 0]] - [0, *((lo + hi) / 2)[1:]]); G = facing(C, G, np.array([1.0, 0, 0]))
    organ = nm[:-2]
    if lobe == 'cerebellum': C[:, 0] = -0.0008                # (where two of them meet in the cut, one lies in front)
    parts.append([f'ORG_{nm}', organ, V, F, False]); parts.append([f'ORG_{nm}', organ, C, G, True])
# what a blade leaves of a brain any other way than down the middle: half of a slice, laid out flat (the game fits it in)
lo, hi = HALF['cerebrum']; m = (lo + hi) / 2; a = np.linspace(0, np.pi, 41); rim = np.stack([lo[0] * np.sin(a), np.full(41, m[1]), m[2] + (hi[2] - lo[2]) / 2 * np.cos(a)], 1)
V = np.concatenate([[[0, m[1], m[2]]], rim * [.5, 1, .5] + [0, 0, m[2] * .5], rim]); F = np.array([(0, 1 + i, 2 + i) for i in range(40)] + [t for i in range(40) for t in ((1 + i, 42 + i, 2 + i), (2 + i, 42 + i, 43 + i))])
parts.append(['ORG_slice_brain_L', 'slice_brain', V, facing(V, F, np.array([0, 1.0, 0])), True])
say('brain')

# ---------- one square for all of them ----------
bpy.ops.object.select_all(action='DESELECT')
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
work = [p for p in parts if p[1] != 'heart']
base, allV, allF, pid = 0, [], [], []
for k, p in enumerate(work):
    allV.append(p[2]); allF.append(p[3] + base); pid += [k] * len(p[3]); base += len(p[2])
allV = np.concatenate(allV); allF = np.concatenate(allF); pid = np.array(pid)
# every piece at its true size (px per m), some finer than others, cut open where it bends most (xatlas) and packed
WEIGHT = {'brain_l': 0.62, 'slice_brain': 0.7, 'cerebellum': 0.9, 'ribs_l': 0.62, 'cartilage_l': 0.5, 'spine': 0.62, 'disc': 0.6, 'cord': 0.7, 'sternum': 0.7, 'trachea': 0.9, 'lung_l': 0.8, 'lung_r': 0.8, 'brainstem': 0.8, 'colon': 0.85, 'small_intestine': 0.9}
import xatlas
atlas = xatlas.Atlas()
for p in work: atlas.add_mesh((p[2] * WEIGHT.get(p[1], 1.0) * 1000).astype(np.float32), p[3].astype(np.uint32))
co = xatlas.ChartOptions(); co.max_iterations = 2; co.max_cost = 3.0; co.normal_deviation_weight = 1.6; co.roundness_weight = 0.02; co.straightness_weight = 4.0
po = xatlas.PackOptions(); po.padding = 3; po.bilinear = True; po.resolution = SIZE; po.bruteForce = False; po.rotate_charts = True
lo_, hi_ = 0.2, 8.0
atlas.generate(co, po)
for k in range(7):                                          # the largest scale that still fits one square
    m = (lo_ + hi_) / 2; po.texels_per_unit = m; atlas.generate(co, po)
    if atlas.atlas_count > 1 or max(atlas.width, atlas.height) > SIZE: hi_ = m
    else: lo_ = m
po.texels_per_unit = lo_; atlas.generate(co, po); lo_ *= 1000
uv = np.zeros((len(allF), 3, 2)); isl = np.zeros(len(allF), np.int64); order = allF; o = q = 0
from scipy.sparse.csgraph import connected_components
for k in range(len(work)):
    _, ix, t = atlas[k]; ix = ix.astype(np.int64); uv[o:o + len(ix)] = t[ix] * [atlas.width, atlas.height]
    g = coo_matrix((np.ones(len(ix) * 2), (np.r_[ix[:, 0], ix[:, 1]], np.r_[ix[:, 1], ix[:, 2]])), (len(t), len(t))); n, l = connected_components(g, directed=False); isl[o:o + len(ix)] = l[ix[:, 0]] + q; q += n; o += len(ix)
P3 = allV[order]
say('unwrapped,', len(np.unique(isl)), 'pieces,', atlas.width, 'x', atlas.height, ',', round(lo_ / 1000, 2), 'pixels to the mm')

# ---------- which point of which shape lies under every pixel ----------
nor = np.zeros_like(allV); fn = np.cross(P3[:, 1] - P3[:, 0], P3[:, 2] - P3[:, 0])
for k in range(3): np.add.at(nor, order[:, k], fn)
nor /= np.linalg.norm(nor, axis=1)[:, None] + 1e-12
bvh = BVHTree.FromPolygons(allV.tolist(), allF.tolist())
# how open every corner lies: rays out of it that hit nothing of the same organ nearby
def openness(V, N, F, reach=0.035, n=40):
    t = BVHTree.FromPolygons(V.tolist(), F.tolist()); g = np.random.default_rng(1).normal(size=(n, 3)); g /= np.linalg.norm(g, axis=1)[:, None]
    out = np.zeros(len(V), np.float32)
    for i in range(len(V)):
        o = Vector(V[i] + N[i] * 0.0009); s = w = 0
        for d in g:
            c = d @ N[i]
            if c < 0: d, c = -d, -c
            h = t.ray_cast(o, Vector(d), reach)[3]; w += c; s += c * (1 if h is None else h / reach * 0.8)
        out[i] = s / max(w, 1e-9)
    return out
ao = np.ones(len(allV), np.float32); b0 = 0
for p in work:
    n = len(p[2])
    if not p[4]: ao[b0:b0 + n] = openness(p[2], nor[b0:b0 + n], p[3], 0.05 if 'brain' in p[1] or p[1] == 'cerebellum' else 0.035)
    b0 += n
say('shade')
own = np.full((SIZE, SIZE), -1, np.int32); bary = np.zeros((SIZE, SIZE, 2), np.float32)
for t in range(len(uv)):
    a, b, c = uv[t]; x0, y0 = np.floor(uv[t].min(0)).astype(int); x1, y1 = np.ceil(uv[t].max(0)).astype(int)
    x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, SIZE - 1), min(y1, SIZE - 1)
    det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    if abs(det) < 1e-9: continue
    X, Y = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
    u = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / det; v = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / det
    m = (u >= -0.02) & (v >= -0.02) & (u + v <= 1.02)
    if not m.any(): continue
    o = own[y0:y1 + 1, x0:x1 + 1]; m &= (o < 0) | ((u >= 0) & (v >= 0) & (u + v <= 1)); o[m] = t
    B = bary[y0:y1 + 1, x0:x1 + 1]; B[m] = np.stack([u, v], -1)[m]
YY, XX = np.nonzero(own >= 0); TT = own[YY, XX]; W = bary[YY, XX]; W = np.stack([1 - W[:, 0] - W[:, 1], W[:, 0], W[:, 1]], 1)
lerp3 = lambda A: (A[order[TT]] * (W[:, :, None] if A.ndim > 1 else W)).sum(1)
PX = lerp3(allV); NX = lerp3(nor); NX /= np.linalg.norm(NX, axis=1)[:, None] + 1e-9; AO = lerp3(ao); PID = pid[TT]
say(len(PX), 'pixels painted,', round(100 * len(PX) / SIZE ** 2), '%')

COL = np.zeros((len(PX), 3), np.float32) + 0.5; HGT = np.zeros(len(PX), np.float32); WET = np.ones(len(PX), np.float32)   # colour (as seen), bumps in mm, shine

# ---------- vessels: trees that branch over a surface from where they come in ----------
def dense(V, F, edge):
    while True:
        L = np.linalg.norm(V[F[:, 0]] - V[F[:, 1]], axis=1).mean()
        if L < edge: return V, F
        E = np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1); U, inv = np.unique(E, axis=0, return_inverse=True); inv = inv.reshape(-1)
        n, m = len(V), len(F); V = np.concatenate([V, V[U].mean(1)]); a, b, c = n + inv[:m], n + inv[m:2 * m], n + inv[2 * m:]
        F = np.concatenate([np.stack([F[:, 0], a, c], 1), np.stack([F[:, 1], b, a], 1), np.stack([F[:, 2], c, b], 1), np.stack([a, b, c], 1)])
def tree(V, F, start, n, r0, rmin, seed, rough=0.9, edge=0.0028):
    """Points along the branches: where, how thick (m), which way is up. start: where the trunk comes in"""
    rg = np.random.default_rng(seed); V, F = dense(V, F, edge)
    E = np.unique(np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1), axis=0)
    w = np.linalg.norm(V[E[:, 0]] - V[E[:, 1]], axis=1) * (1 + rough * (noise(V[E].mean(1), 130, seed) + rg.random(len(E)) * 0.9 + 1) ** 1.6)
    g = coo_matrix((np.r_[w, w], (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), (len(V), len(V))).tocsr()
    N = np.zeros_like(V); f = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    for k in range(3): np.add.at(N, F[:, k], f)
    N /= np.linalg.norm(N, axis=1)[:, None] + 1e-12
    out = []
    starts = np.atleast_2d(start); roots = [int(np.argmin(((V - s) ** 2).sum(1))) for s in starts]
    dist, prev, src = dijkstra(g, indices=roots, return_predecessors=True, min_only=True)
    ok = np.nonzero(np.isfinite(dist))[0]; ends = rg.choice(ok, min(n, len(ok) // 3), replace=False); flow = np.zeros(len(V))
    for e in ends:
        while e >= 0 and prev[e] >= 0: flow[e] += 1; e = prev[e]
    on = np.nonzero(flow > 0)[0]
    # smooth the way they run
    S = V.copy()
    kids = {}
    for v in on: kids.setdefault(prev[v], []).append(v)
    for _ in range(5):
        T = S.copy()
        for v in on:
            q = [S[prev[v]]] + ([S[max(kids[v], key=lambda k: flow[k])]] if v in kids else [])
            if len(q) == 2: T[v] = 0.5 * S[v] + 0.25 * (q[0] + q[1])
        S = T
    top = flow.max()
    rad = np.maximum(rmin, r0 * (flow / top) ** 0.42)
    pts, rs, ns = [], [], []
    for v in on:
        p = prev[v]; ra = rad[v]; rb = min(rad[p], rad[v] * 1.25) if flow[p] > 0 else rad[v]; k = max(2, int(np.linalg.norm(S[v] - S[p]) / 0.00025))
        u = np.linspace(0, 1, k, endpoint=False)[:, None]; pts.append(S[v] * (1 - u) + S[p] * u); rs.append(ra + (rb - ra) * u[:, 0]); ns.append(np.repeat(N[v][None], k, 0))
    return np.concatenate(pts), np.concatenate(rs), np.concatenate(ns)
def draw(sel, T, colour, bump=0.6, soft=0.35, strength=1.0):
    """Lay a tree on the pixels `sel`: distance to the nearest branch, along the surface."""
    P, r, N = T; q = PX[sel]; best = np.full(len(q), 9.0, np.float32)
    for lo, hi in ((0, 0.00032), (0.00032, 0.0007), (0.0007, 0.0016), (0.0016, 0.01)):
        m = (r > lo) & (r <= hi)
        if not m.any(): continue
        d, i = cKDTree(P[m]).query(q, k=1, distance_upper_bound=hi * 1.6 + 0.0012, workers=-1)
        ok = np.isfinite(d); i = np.where(ok, i, 0); v = q - P[m][i]; n = N[m][i]; up = (v * n).sum(1)
        flat = np.sqrt(np.maximum(0, (v * v).sum(1) - up * up)); ok &= (n * NX[sel]).sum(1) > 0.15
        best = np.minimum(best, np.where(ok, flat / r[m][i], 9))
    a = (1 - step(1 - soft, 1 + soft, best)) * strength
    c = COL[sel]; rim = (1 - step(1.0, 2.6, best)) * 0.25 * strength
    c = mix(c, c * [0.86, 0.62, 0.6], rim); hl = np.sqrt(np.maximum(0, 1 - np.minimum(best, 1) ** 2))
    COL[sel] = mix(c, np.array(colour) * (0.72 + 0.42 * hl)[:, None], a)
    HGT[sel] = np.maximum(HGT[sel], HGT[sel] * (1 - a) + a * bump * hl)
    return a

# ---------- the paint of every organ ----------
ART, VEIN = (0.62, 0.05, 0.05), (0.27, 0.07, 0.16)
def lumps_mm(P, f, s, amp): return fbm(P, f, 3, s) * amp
def put(sel, col, hgt, wet): COL[sel] = np.clip(col, 0, 1); HGT[sel] = hgt; WET[sel] = wet
def blood(P, c, s, amount=1.0):   # smears and seepage lying on it
    a = step(0.18, 0.62, fbm(P, 34, 4, s) + 0.35 * fbm(P, 160, 2, s + 9)) * amount
    return mix(c, [0.24, 0.012, 0.018], a * 0.72), a

def lung(sel, V, F, sg):
    P = PX[sel]; d1, d2, w = cells(P, 105, 5); e1, e2, w2 = cells(P + 0.0006 * np.stack([noise(P, 300, k) for k in range(3)], 1), 620, 6)
    seam = 1 - step(0.0, 0.13, d2 - d1); fine = 1 - step(0.0, 0.3, e2 - e1)
    c = mix(np.array([0.80, 0.47, 0.46]), [0.66, 0.31, 0.34], step(-0.4, 0.7, fbm(P, 28, 3, 2))); c = mix(c, [0.88, 0.60, 0.56], (w * 0.55)); c = mix(c, [0.52, 0.2, 0.25], step(0.1, 0.8, fbm(P, 15, 3, 8)) * 0.6)
    c = mix(c, [0.36, 0.2, 0.25], seam * 0.55); c = mix(c, c * 0.8, fine * 0.5)
    soot = step(0.35, 0.75, noise(P, 210, 12)) * (0.3 + 0.7 * seam); c = mix(c, [0.17, 0.12, 0.15], soot * 0.45)
    c, b = blood(P, c, 20, 0.7)
    put(sel, c, 0.55 * step(0, 0.35, d2 - d1) + 0.12 * step(0, 0.4, e2 - e1) + lumps_mm(P, 60, 3, 0.5), 0.8 + 0.2 * b)
    hil = V[np.argmin(np.abs(V[:, 0]) + 0.6 * np.abs(V[:, 1] - V[:, 1].mean()) + 0.3 * np.abs(V[:, 2] - np.median(V[:, 2])))]
    draw(sel, tree(V, F, hil, 120, 0.0016, 0.0002, 31), (0.45, 0.13, 0.2), 0.25, strength=0.55)
def liver(sel, V, F, sg):
    P = PX[sel]; d1, d2, w = cells(P, 480, 5)
    c = mix(np.array([0.33, 0.085, 0.055]), [0.45, 0.15, 0.085], step(-0.5, 0.6, fbm(P, 22, 3, 2))); c = mix(c, [0.22, 0.045, 0.045], step(0.0, 0.7, fbm(P, 40, 3, 7)) * 0.7)
    c = mix(c, c * 1.28, w * 0.35); c = mix(c, [0.2, 0.05, 0.04], (1 - step(0, 0.3, d2 - d1)) * 0.4)
    c, b = blood(P, c, 21, 0.6)
    put(sel, c, 0.1 * step(0, 0.4, d2 - d1) + lumps_mm(P, 45, 3, 0.5), 1)
    draw(sel, tree(V, F, V[np.argmin(V[:, 1] + 0.5 * np.abs(V[:, 0]))], 90, 0.0009, 0.00016, 32), (0.2, 0.03, 0.05), 0.12, strength=0.5)
def bile(sel, V, F, sg):
    P = PX[sel]; c = mix(np.array([0.2, 0.27, 0.07]), [0.42, 0.42, 0.13], step(-0.5, 0.6, fbm(P, 50, 3, 2)))
    put(sel, c, lumps_mm(P, 120, 3, 0.25), 1); draw(sel, tree(V, F, V[np.argmax(V[:, 1])], 60, 0.0008, 0.0002, 33, edge=0.0018), (0.45, 0.1, 0.06), 0.2, strength=0.8)
def stomach(sel, V, F, sg):
    P = PX[sel]; c = mix(np.array([0.82, 0.49, 0.42]), [0.68, 0.32, 0.3], step(-0.4, 0.7, fbm(P, 24, 3, 2)))
    grain = fbm(P * [1, 0.25, 1], 500, 2, 4); c = c * (1 + 0.07 * grain)[:, None]
    c, b = blood(P, c, 22, 0.55); put(sel, c, 0.12 * grain + lumps_mm(P, 36, 3, 1.1), 1)
    hi = V[:, 1] > np.quantile(V[:, 1], 0.7); S = [V[np.argmin(V[:, 1] + 0.2 * np.abs(V[:, 2] - V[:, 2].mean()))], V[hi][np.argmax(V[hi][:, 0] * 1.0)]]
    draw(sel, tree(V, F, S, 190, 0.0015, 0.00022, 34, 1.0), VEIN, 0.5); draw(sel, tree(V, F, [s + 0.004 for s in S], 150, 0.0010, 0.00018, 35, 1.0), ART, 0.45)
    fat = step(0.1, 0.5, fbm(P, 60, 3, 9) + 1.6 - 60 * np.abs(P[:, 1] - V[:, 1].min() - 0.006 - 0.15 * np.abs(P[:, 0]))) ; d1, d2, w = cells(P, 300, 8)
    COL[sel] = mix(COL[sel], mix(np.array([0.86, 0.66, 0.32]), [0.7, 0.4, 0.2], 1 - step(0, 0.35, d2 - d1)), fat); HGT[sel] += fat * (0.6 + 0.8 * step(0, 0.5, d2 - d1))
def spleen(sel, V, F, sg):
    P = PX[sel]; c = mix(np.array([0.33, 0.07, 0.13]), [0.46, 0.15, 0.2], step(-0.4, 0.7, fbm(P, 45, 4, 2))); c = mix(c, [0.62, 0.42, 0.45], step(0.45, 0.8, noise(P, 260, 3)) * 0.35)
    c, b = blood(P, c, 23, 0.5); put(sel, c, lumps_mm(P, 110, 3, 0.55), 1); draw(sel, tree(V, F, V[np.argmin(np.abs(V[:, 0]))], 60, 0.0011, 0.0002, 36), (0.24, 0.03, 0.08), 0.3, strength=0.7)
def pancreas(sel, V, F, sg):
    P = PX[sel]; d1, d2, w = cells(P, 210, 5); s = 1 - step(0, 0.25, d2 - d1)
    c = mix(np.array([0.86, 0.62, 0.42]), [0.78, 0.46, 0.35], w); c = mix(c, [0.55, 0.2, 0.15], s * 0.75); c, b = blood(P, c, 24, 0.5)
    put(sel, c, 1.5 * step(0, 0.55, d2 - d1) + lumps_mm(P, 400, 2, 0.15), 0.9); draw(sel, tree(V, F, V[np.argmax(np.abs(V[:, 0]))], 50, 0.0009, 0.0002, 37, edge=0.002), ART, 0.3, strength=0.8)
def kidney(sel, V, F, sg):
    P = PX[sel]; c = mix(np.array([0.42, 0.13, 0.085]), [0.55, 0.2, 0.13], step(-0.5, 0.6, fbm(P, 30, 3, 2))); c = c * (1 + 0.1 * noise(P, 900, 4))[:, None]
    c, b = blood(P, c, 25, 0.5); put(sel, c, lumps_mm(P, 60, 3, 0.6), 1)
    hil = V[np.argmin(np.abs(V[:, 0]))]; draw(sel, tree(V, F, hil, 80, 0.0013, 0.0002, 38), (0.33, 0.05, 0.08), 0.3, strength=0.8)
    d = np.linalg.norm(P - hil, axis=1); fat = step(0.0, 0.35, 1.0 - d / 0.02 + 0.5 * fbm(P, 90, 3, 5)); d1, d2, w = cells(P, 330, 8)
    COL[sel] = mix(COL[sel], mix(np.array([0.88, 0.7, 0.36]), [0.72, 0.42, 0.2], 1 - step(0, 0.35, d2 - d1)), fat); HGT[sel] += fat * (0.5 + 0.9 * step(0, 0.5, d2 - d1))
def bowel(big):
    def f(sel, V, F, sg):
        P = PX[sel]; a, b_ = (np.array([0.80, 0.55, 0.45]), [0.66, 0.36, 0.32]) if big else (np.array([0.86, 0.53, 0.47]), [0.74, 0.35, 0.33])
        c = mix(a, b_, step(-0.4, 0.7, fbm(P, 30, 3, 2))); g = fbm(P, 420, 2, 4); c = c * (1 + 0.08 * g)[:, None]; c, b = blood(P, c, 26 + big, 0.6)
        put(sel, c, 0.1 * g + lumps_mm(P, 90, 3, 0.55), 1)
        # they come in along the back of it, many small trees
        back = V[V[:, 2] > np.quantile(V[:, 2], 0.45)]; rg = np.random.default_rng(3 + big); S = back[rg.choice(len(back), 16 if big else 26, replace=False)]
        draw(sel, tree(V, F, S, 420, 0.0011, 0.00017, 39 + big, 1.1), VEIN, 0.4, strength=0.9); draw(sel, tree(V, F, S + 0.003, 320, 0.0008, 0.00015, 41 + big, 1.1), ART, 0.35, strength=0.9)
        d1, d2, w = cells(P, 330, 8); fat = step(0.42, 0.62, fbm(P, 42 if big else 34, 3, 9) + (0.12 if big else -0.02))
        COL[sel] = mix(COL[sel], mix(np.array([0.88, 0.68, 0.34]), [0.74, 0.42, 0.2], 1 - step(0, 0.35, d2 - d1)), fat); HGT[sel] += fat * (0.7 + 0.9 * step(0, 0.5, d2 - d1))
    return f
def bladder(sel, V, F, sg):
    P = PX[sel]; c = mix(np.array([0.85, 0.62, 0.52]), [0.72, 0.4, 0.36], step(-0.4, 0.7, fbm(P, 30, 3, 2))); c, b = blood(P, c, 27, 0.5); put(sel, c, lumps_mm(P, 90, 3, 0.4), 1)
    draw(sel, tree(V, F, V[np.argmin(V[:, 1])], 110, 0.0011, 0.0002, 43), ART, 0.35)
def trachea(sel, V, F, sg):
    P = PX[sel]; y = P[:, 1] / 0.0062 + 0.15 * noise(P, 90, 3); r = np.abs(y - np.round(y)) * 2; ring = 1 - step(0.42, 0.62, r)
    cz = V[:, 2].mean(); bk = step(0.002, 0.006, P[:, 2] - np.interp(P[:, 1], np.sort(V[:, 1]), V[np.argsort(V[:, 1]), 2]) - 0.001); ring = ring * (1 - bk)
    c = mix(np.array([0.68, 0.28, 0.26]), [0.89, 0.84, 0.76], ring); c = c * (1 + 0.06 * noise(P, 500, 4))[:, None]; c, b = blood(P, c, 28, 0.6)
    put(sel, c, 1.1 * ring + lumps_mm(P, 200, 2, 0.15), 0.9); draw(sel, tree(V, F, V[np.argmin(V[:, 1])], 60, 0.0005, 0.00014, 44, edge=0.002), ART, 0.15, strength=0.6)
def gristle(sel, V, F, sg):
    P = PX[sel]; c = mix(np.array([0.82, 0.84, 0.80]), [0.72, 0.66, 0.6], step(-0.4, 0.7, fbm(P, 60, 3, 2))); c = c * (1 + 0.04 * noise(P, 700, 4))[:, None]; c, b = blood(P, c, 29, 0.95)
    put(sel, c, lumps_mm(P, 160, 3, 0.3) + 0.4 * b, 0.75)
def bone(sel, V, F, sg):
    P = PX[sel]; A = AO[sel]; g = fbm(P * [1, 1, 1], 240, 3, 4)
    c = mix(np.array([0.86, 0.77, 0.60]), [0.74, 0.58, 0.42], step(-0.4, 0.6, fbm(P, 45, 3, 2))); c = c * (1 + 0.09 * g)[:, None]
    pit = step(0.5, 0.75, noise(P, 1100, 6)); c = mix(c, [0.45, 0.2, 0.14], pit * 0.5)
    red = step(0.15, 0.75, fbm(P, 70, 3, 30) * 0.8 + 1.25 * (1 - A)); c = mix(c, [0.42, 0.06, 0.05], red * 0.8)     # meat and blood left in the hollows
    st = step(0.35, 0.6, fbm(P, 110, 3, 31) + 0.5 * (1 - A)); c = mix(c, [0.5, 0.1, 0.08], st * 0.75)
    put(sel, c, 0.12 * g - 0.25 * pit + 0.7 * st + 0.3 * red, 0.42 + 0.5 * np.maximum(red, st))
def disc(sel, V, F, sg):
    P = PX[sel]; g = np.sin(P[:, 1] * 5200 + 3 * noise(P, 150, 2)); c = mix(np.array([0.76, 0.76, 0.72]), [0.62, 0.52, 0.48], 0.5 + 0.5 * g); c, b = blood(P, c, 30, 0.8); put(sel, c, 0.15 * g, 0.8)
def cord(sel, V, F, sg):
    P = PX[sel]; c = mix(np.array([0.90, 0.80, 0.66]), [0.76, 0.56, 0.46], step(-0.4, 0.7, fbm(P, 80, 3, 2))); c, b = blood(P, c, 36, 0.8); put(sel, c, lumps_mm(P, 260, 3, 0.25), 1)
    draw(sel, tree(V, F, V[np.argmax(V[:, 1])], 90, 0.0008, 0.00018, 48, edge=0.002), ART, 0.3)
def brain(lobe):
    def f(sel, V, F, sg):
        P = PX[sel]; k = np.abs(fold_of(P, lobe)); g = 1 - step(0.0, 0.15 if lobe == 'cerebrum' else 0.12, k); top = step(0.03, 0.42, k)
        c = mix(np.array([0.66, 0.36, 0.35]), [0.86, 0.60, 0.55], top); c = mix(c, [0.74, 0.42, 0.42], step(-0.2, 0.7, fbm(P, 60, 3, 4)) * 0.6); c = mix(c, [0.2, 0.02, 0.035], g * 0.92); c, b = blood(P, c, 31, 0.45)
        put(sel, c, 2.6 * top + lumps_mm(P, 300, 2, 0.12), 1)
        lo, hi = HALF[lobe]; m = (lo + hi) / 2
        S = [V[np.argmin(((V - [0.7 * lo[0], lo[1] + 0.02, m[2] + dz]) ** 2).sum(1))] for dz in (-0.07, 0.0, 0.08)] if lobe == 'cerebrum' else V[np.argmin(V[:, 1])]
        draw(sel, tree(V, F, S, 260 if lobe == 'cerebrum' else 80, 0.0016, 0.00026, 45, 1.2, 0.0045), VEIN, 0.7, strength=0.9); draw(sel, tree(V, F, np.atleast_2d(S) + [0, 0.004, 0.006], 200 if lobe == 'cerebrum' else 60, 0.0011, 0.00022, 46, 1.2, 0.0045), ART, 0.6, strength=0.95)
    return f
def stem(sel, V, F, sg):
    P = PX[sel]; c = mix(np.array([0.84, 0.68, 0.58]), [0.72, 0.48, 0.42], step(-0.4, 0.7, fbm(P, 60, 3, 2))); c, b = blood(P, c, 32, 0.6); put(sel, c, 0.3 * np.sin(P[:, 0] * 900) + lumps_mm(P, 90, 3, 0.4), 1)
    draw(sel, tree(V, F, V[np.argmin(V[:, 1])], 50, 0.0009, 0.0002, 47, edge=0.0025), ART, 0.35)

# cut faces. d: mm in from the edge of the cut
def cut_meat(base, dark, f, holes=None, wall=None):
    def g(sel, d):
        P = PX[sel]; c = mix(np.array(base), dark, step(-0.4, 0.6, fbm(P, 70, 3, 3))); c = c * (1 + 0.14 * noise(P, f, 4))[:, None]; h = 0.3 * noise(P, f, 4)
        if holes:                                          # vessels cut across
            d1, d2, w = cells(P, holes, 9); r = 0.1 + 0.2 * w * w; k = d1 / r; on = w > 0.35
            c = mix(c, [0.84, 0.62, 0.52], on * (1 - step(1.0, 1.35, k))); c = mix(c, [0.10, 0.008, 0.014], on * (1 - step(0.62, 0.8, k))); h = h + on * (0.7 * np.exp(-((k - 0.95) / 0.25) ** 2) - 1.2 * (1 - step(0.6, 0.85, k)))
        c = mix(c, [0.62, 0.36, 0.32], 1 - step(0.25, 0.7, d)); return c, h, np.ones(len(P))
    return g
def cut_tube(wall, inner, content):                        # a wall round a hollow
    def g(sel, d):
        P = PX[sel]; w = wall * (1 + 0.25 * fbm(P, 130, 2, 5)); fold = 0.8 * np.maximum(0, fbm(P, 420, 2, 6)); t = d / w - fold * step(0.55, 1, d / w)
        c = mix(np.array([0.82, 0.5, 0.43]), [0.9, 0.68, 0.58], step(0.15, 0.4, t) * (1 - step(0.5, 0.7, t))); c = mix(c, inner, step(0.6, 0.75, t))
        deep = step(1.0, 1.25, t); n = fbm(P, 160, 3, 7); c = mix(c, mix(np.array(content), np.array(content) * 0.45, step(-0.3, 0.6, n)), deep)
        return c, 1.4 * (1 - deep) + 0.5 * np.exp(-((t - 0.9) / 0.15) ** 2) + 0.7 * n * deep, np.ones(len(P))
    return g
def cut_bone(sel, d):
    P = PX[sel]; e1, e2, w = cells(P, 640, 6); s1, s2, _ = cells(P, 330, 7)
    web = 1 - step(0.08, 0.3, np.minimum(e2 - e1, (s2 - s1) * 1.5)); hard = 1 - step(0.9, 1.7, d + 0.5 * noise(P, 400, 2))
    c = mix(mix(np.array([0.33, 0.045, 0.045]), [0.5, 0.12, 0.09], w), [0.88, 0.74, 0.58], web); c = mix(c, [0.90, 0.82, 0.66], hard); b = np.maximum(step(0.1, 0.65, fbm(P, 60, 3, 8)) * 0.6, step(0.35, 0.6, fbm(P, 24, 3, 18)) * 0.75); c = mix(c, c * [0.62, 0.12, 0.12] + [0.1, 0, 0], b)
    return c, 0.9 * np.maximum(web, hard) + 0.2, 0.6 + 0.3 * b
def cut_disc(sel, d):
    P = PX[sel]; g = np.sin(d * 9 + 2 * noise(P, 200, 3)); c = mix(np.array([0.82, 0.80, 0.74]), [0.7, 0.62, 0.56], 0.5 + 0.5 * g); c = mix(c, [0.80, 0.70, 0.66], step(1.6, 2.6, d)); return c, 0.2 * g, np.ones(len(P)) * 0.9
def cut_cord(sel, d):
    P = PX[sel]; c = mix(np.array([0.93, 0.86, 0.75]), [0.80, 0.64, 0.56], step(-0.2, 0.7, fbm(P * [1, 0.25, 1], 420, 3, 3))); c = mix(c, [0.66, 0.44, 0.42], step(1.6, 2.6, d)); c, b = blood(P, c, 37, 0.6); return c, 0.2 * noise(P, 500, 2), np.ones(len(P))
def cut_brain(sel, d):
    P = PX[sel]; lo, hi = HALF['cerebrum']; m = (lo + hi) / 2; y, z = (P[:, 1] - m[1]) / ((hi[1] - lo[1]) / 2), -(P[:, 2] - m[2]) / ((hi[2] - lo[2]) / 2)   # z: 1 at the forehead
    k = np.abs(fold_of(P, 'cerebrum')); reach = 24 + 9 * noise(P, 22, 5); sul = np.where(d < reach, k * 8, 99) + step(reach - 9, reach, d) * 9            # mm from a groove reaching in
    grey = np.minimum(d, sul); band = 1 - step(3.0, 3.8, grey + 0.5 * noise(P, 160, 6)); gap = 1 - step(0.35, 0.95, sul)
    c = mix(np.array([0.91, 0.83, 0.74]), [0.85, 0.72, 0.64], step(-0.4, 0.6, fbm(P, 40, 3, 3))); c = mix(c, [0.68, 0.45, 0.43], band); c = mix(c, [0.60, 0.36, 0.36], band * step(1.2, 2.6, grey) * 0.5); c = mix(c, [0.24, 0.03, 0.045], gap)
    h = 0.5 - 1.6 * gap - 0.15 * band
    # the white arch over the hollow in the middle, the grey lumps under it
    e = np.hypot((y + 0.02) / 0.36, (z - 0.04) / 0.56); a = np.arctan2(y + 0.02, z - 0.04)
    top = step(-0.45, -0.15, np.sin(a) + 0.1); arch = (1 - step(0.075, 0.1, np.abs(e - 0.86))) * top; vent = (1 - step(0.055, 0.08, np.abs(e - 0.68))) * step(0.0, 0.25, np.sin(a))
    in_ = 1 - step(0.93, 0.98, e); c = mix(c, [0.90, 0.82, 0.74], in_ * top); h = np.where(in_ > 0.5, 0.4, h)
    th = 1 - step(0.8, 0.9, np.hypot((y + 0.13) / 0.2, (z + 0.02) / 0.27) + 0.06 * noise(P, 60, 2)); c = mix(c, [0.72, 0.52, 0.48], th); c = mix(c, [0.84, 0.70, 0.62], th * step(0.3, 0.7, noise(P, 330, 3)) * 0.5)
    c = mix(c, [0.95, 0.90, 0.83], arch); c = c * (1 + 0.05 * arch * np.sin(a * 60))[:, None]; c = mix(c, [0.16, 0.015, 0.03], vent * 0.95); h = h + 0.5 * arch - 1.8 * vent
    d1, d2, w = cells(P, 120, 9); dot = (w > 0.55) * (1 - step(0.03, 0.06, d1)); c = mix(c, [0.45, 0.04, 0.05], dot * (1 - band)); c, b = blood(P, c, 33, 0.35)
    return c, h, np.ones(len(P))
def cut_across(sel, d):                                    # half a slice of it: x from the middle line (0) to the side (1), z from the back (-1) to the front
    P = PX[sel]; lo, hi = HALF['cerebrum']; m = (lo + hi) / 2; x, z = P[:, 0] / lo[0], -(P[:, 2] - m[2]) / ((hi[2] - lo[2]) / 2); mid = (1 - step(0.42, 0.5, np.abs(z))) * (1 - step(0.06, 0.12, x))
    k = np.abs(fold_of(P, 'cerebrum')); reach = 21 + 9 * noise(P, 26, 5); sul = np.where(d < reach, k * 8, 99) + step(reach - 8, reach, d) * 9 + mid * 99
    grey = np.minimum(d + mid * 99, sul); band = 1 - step(2.7, 3.4, grey + 0.5 * noise(P, 160, 6)); gap = 1 - step(0.35, 0.95, sul)
    c = mix(np.array([0.91, 0.83, 0.74]), [0.85, 0.72, 0.64], step(-0.4, 0.6, fbm(P, 40, 3, 3))); c = mix(c, [0.68, 0.44, 0.42], band); c = mix(c, [0.58, 0.34, 0.35], band * step(1.0, 2.4, grey) * 0.5); c = mix(c, [0.24, 0.03, 0.045], gap)
    lump = lambda X, Z, a, b: 1 - step(0.86, 0.96, np.hypot((x - X) / a, (z - Z) / b) + 0.07 * noise(P, 70, 2))
    core = np.maximum(np.maximum(lump(0.17, -0.12, 0.13, 0.17), lump(0.43, 0.03, 0.13, 0.25)), lump(0.24, 0.27, 0.075, 0.13))
    c = mix(c, [0.70, 0.49, 0.46], core * (1 - band)); c = mix(c, [0.86, 0.72, 0.64], core * step(0.25, 0.7, np.sin((x * 60 + z * 25) + 2 * noise(P, 90, 4))) * 0.4)
    w = 0.045 * np.sqrt(np.maximum(0, 1 - (z / 0.5) ** 2)) + 0.03 * step(0.25, 0.45, -z) * (1 - step(0.45, 0.6, -z)); vent = 1 - step(0.75, 1.1, np.abs(x - (0.05 + 0.5 * z * z)) / np.maximum(w, 1e-4)); c = mix(c, [0.16, 0.015, 0.03], vent * 0.95)
    d1, d2, u = cells(P, 120, 9); dot = (u > 0.5) * (1 - step(0.03, 0.06, d1)); c = mix(c, [0.45, 0.04, 0.05], dot * (1 - band)); c, b = blood(P, c, 38, 0.4)
    return c, 0.5 - 1.6 * gap - 0.15 * band - 1.6 * vent, np.ones(len(P))
def cut_leaf(sel, d):                                      # the cerebellum: a white tree with leaves of grey
    P = PX[sel]; lo, hi = HALF['cerebellum']; r = np.array([0, lo[1] + 0.42 * (hi[1] - lo[1]), lo[2] + 0.18 * (hi[2] - lo[2])]); v = P - r; a = np.arctan2(v[:, 1], v[:, 2]) + 0.25 * noise(P, 45, 3); q = np.hypot(v[:, 1], v[:, 2]) * 1000
    big = np.abs(((a * 7 / np.pi) % 1) - 0.5) * 2; tw = np.abs((((a * 21 / np.pi) + q * 0.03) % 1) - 0.5) * 2
    white = np.maximum(1 - step(0.10, 0.24, 1 - big + q * 0.004), (1 - step(6, 11, q))); white = np.maximum(white, (1 - step(0.10, 0.25, 1 - tw)) * step(10, 18, q)); white *= step(1.0, 2.6, d)
    gap = (1 - step(0.05, 0.13, big)) * step(8, 16, q); fine = 0.5 + 0.5 * np.sin(q * 3.2 + 3 * noise(P, 120, 4))
    c = mix(np.array([0.70, 0.44, 0.42]), [0.58, 0.32, 0.33], fine * 0.7); c = mix(c, [0.93, 0.86, 0.78], white); c = mix(c, [0.22, 0.03, 0.045], gap); c, b = blood(P, c, 34, 0.3)
    return c, 0.4 + 0.3 * white - 1.2 * gap - 0.15 * fine, np.ones(len(P))
def cut_stem(sel, d):
    P = PX[sel]; c = mix(np.array([0.88, 0.78, 0.68]), [0.74, 0.56, 0.5], step(-0.3, 0.6, fbm(P * [1, 0.3, 1], 160, 3, 3))); c, b = blood(P, c, 35, 0.4); return c, 0.2 * noise(P, 300, 2), np.ones(len(P))

SKIN = {'lung_l': lung, 'lung_r': lung, 'liver': liver, 'gallbladder': bile, 'stomach': stomach, 'spleen': spleen, 'pancreas': pancreas, 'kidney_l': kidney, 'kidney_r': kidney, 'small_intestine': bowel(0), 'duodenum': bowel(0),
        'colon': bowel(1), 'bladder': bladder, 'trachea': trachea, 'cartilage_l': gristle, 'cartilage_r': gristle, 'ribs_l': bone, 'ribs_r': bone, 'spine': bone, 'sternum': bone, 'disc': disc, 'cord': cord, 'brain_l': brain('cerebrum'), 'cerebellum': brain('cerebellum'), 'brainstem': stem}
CUT = {'liver': cut_meat([0.42, 0.12, 0.08], [0.3, 0.06, 0.05], 700, 95), 'pancreas': cut_meat([0.86, 0.62, 0.44], [0.7, 0.38, 0.28], 400, 150), 'stomach': cut_tube(3.2, [0.72, 0.26, 0.22], [0.22, 0.09, 0.04]), 'colon': cut_tube(2.2, [0.74, 0.32, 0.26], [0.2, 0.12, 0.05]),
       'small_intestine': cut_tube(1.7, [0.78, 0.34, 0.28], [0.34, 0.1, 0.06]), 'duodenum': cut_tube(1.7, [0.78, 0.34, 0.28], [0.34, 0.16, 0.05]), 'bladder': cut_tube(3.6, [0.8, 0.44, 0.38], [0.2, 0.07, 0.03]), 'spine': cut_bone, 'sternum': cut_bone, 'disc': cut_disc, 'cord': cut_cord,
       'brain_l': cut_brain, 'slice_brain': cut_across, 'cerebellum': cut_leaf, 'brainstem': cut_stem}

mask = own >= 0
which = np.full((SIZE, SIZE), -1, np.int32); which[mask] = isl[own[mask]]
rimd = np.zeros((SIZE, SIZE), np.float32)                   # px to the edge of the piece it lies in
e = np.zeros((SIZE, SIZE), bool); e[1:-1, 1:-1] = (which[1:-1, 1:-1] == which[:-2, 1:-1]) & (which[1:-1, 1:-1] == which[2:, 1:-1]) & (which[1:-1, 1:-1] == which[1:-1, :-2]) & (which[1:-1, 1:-1] == which[1:-1, 2:]) & mask[1:-1, 1:-1]
rimd = distance_transform_edt(e)
pxmm = np.array([lo_ / 1000 * WEIGHT.get(p[1], 1.0) for p in work])[PID]
for k, p in enumerate(work):
    sel = np.nonzero(PID == k)[0]
    if not len(sel): continue
    if p[4]:
        c, h, w = CUT[p[1]](sel, rimd[YY[sel], XX[sel]] / pxmm[sel]); put(sel, c, h, w)
    else: SKIN[p[1]](sel, p[2], p[3], 1 if p[0].endswith('R') else -1)
say('painted')
# shade in the hollows: darker and bloodier
s = np.clip((AO - 0.35) / 0.5, 0, 1); COL *= (0.42 + 0.58 * s)[:, None] ** [0.8, 1.15, 1.1]

# ---------- the pictures ----------
def spread(A, m, n=6):   # colour over the edges of the pieces, so nothing dark bleeds in from between them
    i = distance_transform_edt(~m, return_distances=False, return_indices=True); return A[i[0], i[1]]
img = np.zeros((SIZE, SIZE, 3), np.float32); img[YY, XX] = np.clip(COL, 0, 1); img = spread(img, mask)
h = np.zeros((SIZE, SIZE), np.float32); h[YY, XX] = HGT; h = spread(h, mask); wet = np.ones((SIZE, SIZE), np.float32); wet[YY, XX] = WET; wet = spread(wet, mask)
den = np.zeros((SIZE, SIZE), np.float32); den[YY, XX] = pxmm; den = spread(den, mask)
gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2 * den; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2 * den      # mm up per mm along
k = np.sqrt(1 + gx * gx + gy * gy); n = np.stack([-gx / k, -gy / k], -1)
half = SIZE // 2; small = lambda a: a.reshape(half, 2, half, 2, *a.shape[2:]).mean((1, 3))
nm = np.concatenate([small(n) * 0.5 + 0.5, small(wet)[..., None]], -1)
(OUT / 'gore').mkdir(exist_ok=True)
Image.fromarray((img * 255 + 0.5).astype(np.uint8)).save(OUT / 'gore/organs.webp', quality=84, method=6)
Image.fromarray((np.clip(nm, 0, 1) * 255 + 0.5).astype(np.uint8)).save(OUT / 'gore/organs-n.webp', quality=82, method=6)
say('pictures', (OUT / 'gore/organs.webp').stat().st_size // 1024, 'KB', (OUT / 'gore/organs-n.webp').stat().st_size // 1024, 'KB')

# ---------- the shapes, with the picture's coordinates (first row at the top: v as the game's textures read it) ----------
def material(n): return bpy.data.materials.get(n) or bpy.data.materials.new(n)
def export(name, groups):
    vs, fs, uvs, ms, mats = [], [], [], [], []; o = 0
    for V, F, U, m in groups:
        if m not in mats: mats.append(m)
        vs.append(to_bl(V)); fs.append(F + o); uvs.append(U); ms += [mats.index(m)] * len(F); o += len(V)
    me = bpy.data.meshes.new(name); me.from_pydata(np.concatenate(vs).tolist(), [], np.concatenate(fs).tolist())
    for m in mats: me.materials.append(material(m))
    l = me.uv_layers.new(name='UVMap'); u = np.concatenate(uvs).reshape(-1, 2); l.data.foreach_set('uv', np.stack([u[:, 0], 1 - u[:, 1]], 1).ravel().astype(np.float32))
    me.polygons.foreach_set('material_index', ms); me.polygons.foreach_set('use_smooth', [True] * len(ms)); me.update()
    bpy.context.scene.collection.objects.link(bpy.data.objects.new(name, me))
by_name = {}; b0 = 0
for k, p in enumerate(work):
    m = MAT[{'disc': 'spine', 'cord': 'spine', 'slice_brain': 'brain_l'}.get(p[1], p[1])]
    by_name.setdefault(p[0], []).append((p[2], p[3], uv[pid == k] / SIZE, m + ('_Cut' if p[4] else '')))
for to, of in MIRROR.items(): by_name[to] = [(V * [-1, 1, 1], F[:, ::-1], U[:, ::-1], m) for V, F, U, m in by_name[of]]
for p in parts:
    if p[1] == 'heart': by_name.setdefault(p[0], []).append((p[2], p[3], np.zeros((len(p[3]), 3, 2)), 'MAT_Organ_Heart'))
for n_, g in by_name.items(): export(n_, g)
bpy.ops.export_scene.gltf(filepath=str(OUT / 'ape-organs.glb'), export_format='GLB', export_normals=True, export_yup=True, export_animations=False, export_skins=False, export_morph=False)
say('shapes', (OUT / 'ape-organs.glb').stat().st_size // 1024, 'KB', sum(len(g[1]) for q in by_name.values() for g in q), 'triangles')

"""One-piece player ape: head, body and hands of assets/ape-player.glb welded into one skin and smoothed to
Shady's one-piece mesh, then cut into the game's four pieces along the joins (same points, normals and weights
on both sides, so no join shows). See README.
  python3 build_player_onepiece.py <his ape-player-onepiece.glb> <ape-player.glb before welding> <out.glb>"""
import sys, json, bpy, bmesh, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
HIS, SRC, OUT = sys.argv[1:4]
INFO = json.load(open(SRC.replace('.glb', '.json')))   # (its .json beside it)
NECK = 0.535                       # the head and the body were one skin, cut here (build_player_shady.py)
HAND_END, ARM_END = 0.138, 0.158   # m up the arm from the palm: the hand's skin ends, the arm's begins; bridged between
BEND = (0.03, 0.19)                # the skin goes from the hand's bone to the forearm's over this stretch (the joint is at 0.1)
FULLER = 0.22                      # how much thicker the wrist is at its joint
g2b = lambda a: np.array([a[0], -a[2], a[1]])

def pos(me): 
    a = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', a); return a.reshape(-1, 3).astype(float)
def bvh(me): return BVHTree.FromPolygons([v.co.copy() for v in me.vertices], [p.vertices[:] for p in me.polygons])
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=HIS)
his = next(o for o in bpy.data.objects if o.type == 'MESH' and 'onepiece' in o.name)
HIS_T = bvh(his.data)
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
bpy.ops.import_scene.gltf(filepath=SRC)
ob = {n: bpy.data.objects['SM_ApePlayer_' + n] for n in ('body', 'head', 'hand_L', 'hand_R')}
PART = {'body': 0, 'head': 1, 'hand_L': 2, 'hand_R': 3}
groups = [g.name for g in ob['body'].vertex_groups]
GRIP = {S: (g2b(INFO['grips'][S]['origin']), g2b(INFO['grips'][S]['y'])) for S in 'LR'}
def up_arm(P, S): return (P - GRIP[S][0]) @ GRIP[S][1]
def on_arm(P, S): return (P[..., 0] * (-1 if S == 'L' else 1) > 0.5)

for n, o in ob.items():
    o.data.name = n + '_src'
    for g in groups:
        if g not in o.vertex_groups: o.vertex_groups.new(name=g)
    assert [g.name for g in o.vertex_groups] == groups, n
    for a in ('_JAW', '_PART'):
        if a not in o.data.attributes: o.data.attributes.new(a, 'FLOAT', 'POINT')
    o.data.attributes['_PART'].data.foreach_set('value', np.full(len(o.data.vertices), PART[n], np.float32))
    if not o.data.uv_layers: o.data.uv_layers.new(name=ob['body'].data.uv_layers[0].name)
    if 'custom_normal' in o.data.attributes: o.data.attributes.remove(o.data.attributes['custom_normal'])
    bm = bmesh.new(); bm.from_mesh(o.data)
    if n in ('body', 'head'):       # the lids on the cut
        lid = [f for f in bm.faces if all(abs(v.co.z - NECK) < 2e-4 for v in f.verts)]
        bmesh.ops.delete(bm, geom=lid, context='FACES')
    for S in 'LR':
        if n not in ('body', 'hand_' + S): continue
        o0, up = GRIP[S]; cut = ARM_END if n == 'body' else HAND_END
        near = [f for f in bm.faces if on_arm(np.array(f.calc_center_median()), S)]
        geom = set(near) | {e for f in near for e in f.edges} | {v for f in near for v in f.verts}
        bmesh.ops.bisect_plane(bm, geom=list(geom), dist=1e-5, plane_co=Vector(o0 + up * cut), plane_no=Vector(up),
                               clear_inner=n == 'body', clear_outer=n != 'body')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(o.data); bm.free()

# ---- one mesh
for o in bpy.data.objects: o.select_set(o in ob.values())
bpy.context.view_layer.objects.active = ob['body']
eyes = {c: c.matrix_world.copy() for c in ob['head'].children}
bpy.ops.object.join()
U = ob['body']; me = U.data
bm = bmesh.new(); bm.from_mesh(me)
J = bm.verts.layers.float['_JAW']; PL = bm.verts.layers.float['_PART']
def groups_at(vs, d):
    from mathutils.kdtree import KDTree
    kd = KDTree(len(vs))
    for i, v in enumerate(vs): kd.insert(v.co, i)
    kd.balance(); tm = {}
    for v in vs:
        if v in tm: continue
        for _, i, _ in kd.find_range(v.co, d):
            w = vs[i]
            if w is not v and w not in tm and abs(w[J] - v[J]) < 1e-4: tm[w] = v   # (the lips stay apart)
    return {a: b for a, b in tm.items() if b not in tm}
bmesh.ops.weld_verts(bm, targetmap=groups_at([v for v in bm.verts], 1e-4))
bmesh.ops.weld_verts(bm, targetmap=groups_at([v for v in bm.verts if v.is_boundary and abs(v.co.z - NECK) < 1e-3], 4e-4))
def loops():
    seen, out = set(), []
    for e in bm.edges:
        if not e.is_boundary or e in seen: continue
        st, L = [e], []
        while st:
            x = st.pop()
            if x in seen: continue
            seen.add(x); L.append(x)
            st += [k for v in x.verts for k in v.link_edges if k.is_boundary and k not in seen]
        out.append(L)
    return out
for S in 'LR':
    pick = {}
    for L in loops():
        c = np.mean([v.co[:] for e in L for v in e.verts], 0)
        if not on_arm(c, S): continue
        t = up_arm(c, S); k = 'hand' if abs(t - HAND_END) < .004 else 'arm' if abs(t - ARM_END) < .004 else None
        print(S, 'loop', len(L), round(float(t), 4), k)
        if k and len(L) > len(pick.get(k, [])): pick[k] = L
    r = bmesh.ops.bridge_loops(bm, edges=pick['hand'] + pick['arm'])
    es = {e for f in r['faces'] for e in f.edges} - set(pick['hand']) - set(pick['arm'])
    bmesh.ops.subdivide_edges(bm, edges=list(es), cuts=2, use_grid_fill=True)
print('open loops left', [(len(L), tuple(round(x, 3) for x in L[0].verts[0].co)) for L in loops()])
rest = [L for L in loops() if len(L) < 12]
if rest: bmesh.ops.holes_fill(bm, edges=[e for L in rest for e in L], sides=12)
bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
bmesh.ops.dissolve_degenerate(bm, edges=list(bm.edges), dist=1e-5)
bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(me); bm.free()

# ---- smooth: Taubin (keeps the volume), then to Shady's own smoothed surface wherever that is whole
P0 = pos(me); n = len(P0); E = np.array([e.vertices[:] for e in me.edges])
jaw = np.empty(n, np.float32); me.attributes['_JAW'].data.foreach_get('value', jaw)
deg = np.bincount(E.ravel(), minlength=n)[:, None]
def lap(P):
    s = np.zeros_like(P)
    for k in range(3): s[:, k] = np.bincount(E[:, 0], P[E[:, 1], k], n) + np.bincount(E[:, 1], P[E[:, 0], k], n)
    return s / np.maximum(deg, 1) - P
lips = np.zeros(n, bool)
from mathutils.kdtree import KDTree
kd = KDTree(n)
for i, p in enumerate(P0): kd.insert(p, i)
kd.balance()
for i in range(n):
    for _, k, _ in kd.find_range(P0[i], 1e-4):
        if abs(jaw[k] - jaw[i]) >= 1e-4: lips[i] = True
lipP = P0[lips]
dl = np.min(np.linalg.norm(P0[:, None] - lipP[None], axis=2), 1)
arm = np.zeros(n); wr = np.zeros(n)
for S in 'LR':
    t = up_arm(P0, S); on = on_arm(P0, S)
    wr = np.maximum(wr, on * ss(.05, .11, t) * (1 - ss(.19, .24, t)))
    arm = np.maximum(arm, on * (1 - ss(.10, .16, t)))      # the fingers and palm: already smooth
nk = 1 - ss(0.02, 0.07, np.abs(P0[:, 2] - NECK))
move = np.maximum(1 - arm, wr) * ss(0.004, 0.03, dl)       # the mouth stays exactly as it was
def taubin(P, it, w):
    w = w[:, None]
    for _ in range(it): P = P + .6 * w * lap(P); P = P - .63 * w * lap(P)
    return P
P = taubin(P0, 30, move)
P = taubin(P, 60, np.maximum(nk, wr) * move)
for S in 'LR':       # a skin blended between two bones gets thinner where it bends: a little thicker there
    t = up_arm(P, S); o_, u_ = GRIP[S]; on = on_arm(P, S) & (t > .04) & (t < .26)
    k = FULLER * ss(.06, .13, t) * (1 - ss(.16, .25, t)) * on
    axis = np.array([np.average(P[on & (abs(t - q) < .012)], 0, None) for q in np.linspace(.06, .25, 10)])
    mid = np.stack([np.interp(t, np.linspace(.06, .25, 10), axis[:, i]) for i in range(3)], 1)
    d_ = P - mid; d_ -= (d_ @ u_)[:, None] * u_; P = P + d_ * k[:, None]
D = np.zeros(n)
for i in range(n):
    D[i] = HIS_T.find_nearest(P[i])[3]
z = P[:, 2]
for a, b in ((-.2, .1), (.1, .3), (.3, .45), (.45, .53), (.53, .58), (.58, .9)):
    k = (z >= a) & (z < b); print('to his surface, z', a, b, 'median/95/max mm', np.round(np.percentile(D[k], [50, 95, 100]) * 1000, 2))
me.vertices.foreach_set('co', P.astype(np.float32).ravel()); me.update()
for p in me.polygons: p.use_smooth = True

# ---- weights: the neck hangs on the chest, the wrist bends evenly from the hand to the forearm's twist bone
gi = {g: i for i, g in enumerate(groups)}
W = np.zeros((n, len(groups)))
for v in me.vertices:
    for g in v.groups: W[v.index, g.group] += g.weight
part = np.empty(n, np.float32); me.attributes['_PART'].data.foreach_get('value', part)
arms = on_arm(P0, 'L') | on_arm(P0, 'R')
ishead = ~arms & (P0[:, 2] > NECK - 1e-4)
near = ~arms & ~ishead & (P0[:, 2] > NECK - .04)
print('not on the chest near the neck, before: max', np.round((1 - W[near][:, gi['chest']]).max(), 3))
c = np.where(arms, 0, np.where(ishead, 1, ss(NECK - .04, NECK - .008, P0[:, 2])))[:, None]
W = W * (1 - c); W[:, gi['chest']] += c[:, 0]
isH = arms & (part > 1e-3)
for S in 'LR':
    t = up_arm(P0, S); on = on_arm(P0, S); H, T = gi['hand_' + S], gi['ftwist_' + S]
    br = isH & on & (np.abs(part - PART['hand_' + S]) > 1e-3); W[br] = 0; W[br, H] = 1      # the bridge
    arm_ = on & ~isH; W[arm_, T] += W[arm_, H]; W[arm_, H] = 0
    f = ss(*BEND, t)[:, None]
    A = W * f; A[:, H] += 1 - f[:, 0]                       # the arm's skin: some of it goes with the hand
    B = W * (1 - f); B[:, T] += f[:, 0]                     # the hand's: some of it stays with the arm
    W = np.where(arm_[:, None], A, np.where((isH & on)[:, None], B, W))
kill = np.argsort(-W, 1)[:, 4:]; np.put_along_axis(W, kill, 0, 1)
print('weightless', (W.sum(1) < .3).sum()); W /= W.sum(1, keepdims=True)

# ---- the skin's colours over the bridge are the hand's (its corners have no place in his texture)
F = np.array([p.vertices[:] for p in me.polygons]); C0 = P0[F].mean(1)
fp = np.where(arms[F].all(1), np.where((part[F] > 1e-3).any(1), np.where(C0[:, 0] < 0, 2, 3), 0), np.where(C0[:, 2] > NECK, 1, 0))
ca = me.color_attributes.active_color or me.color_attributes[0]; print('colour', ca.name, ca.domain, ca.data_type)
assert ca.domain == 'CORNER'
col = np.empty(len(ca.data) * 4, np.float32); ca.data.foreach_get('color', col); col = col.reshape(-1, 3, 4)
hv = isH & (np.abs(part - np.round(part)) < 1e-3) & (part > 1.5)
for q in (2, 3):
    f = fp == q; ok = hv[F] & (np.abs(part[F] - q) < 1e-3)
    mean = np.median(col[f][ok[f]], 0); print('hand colour', mean, 'arm next to it', np.median(col[(fp == 0) & (np.linalg.norm(C0 - GRIP['LR'[q - 2]][0], axis=1) < .2)].reshape(-1, 4), 0))
    b = f[:, None] & ~ok; col[b] = mean
    # the hand's grey fades to the arm's over the bridge
    a = (fp == 0); arm_v = {}
    for i in np.nonzero(a & arms[F].all(1))[0]:
        for k in range(3): arm_v[F[i, k]] = col[i, k, 0]
    for i in np.nonzero(f)[0]:
        for k in range(3):
            if F[i, k] in arm_v and part[F[i, k]] < 1e-3: col[i, k, 0] = arm_v[F[i, k]]
# the body's shade under the chin stopped dead at the cut: spread it over both sides
vi = F.ravel(); ao = np.bincount(vi, col[..., 0].ravel(), n) / np.maximum(np.bincount(vi, minlength=n), 1)
w_ = np.where(arms, 0, 1 - ss(.015, .06, np.abs(P0[:, 2] - NECK))) * (jaw < .5); s_ = ao.copy()
for _ in range(60): s_ = s_ + (.5 * w_ * lap(np.repeat(s_[:, None], 3, 1))[:, 0])
k = np.minimum(1, w_ * 2)[F]; col[..., 0] = col[..., 0] * (1 - k) + s_[F] * k
ca.data.foreach_set('color', col.ravel())

# ---- the four pieces, cut along the joins: the points on a cut keep the whole skin's normals on both sides
N = np.array([v.normal[:] for v in me.vertices])
inp = np.zeros((n, 4), bool)
for q in range(4): inp[np.unique(F[fp == q]), q] = True
seam = inp.sum(1) > 1
necks = inp[:, 0] & inp[:, 1]; print('join points', seam.sum(), 'neck height', P[necks, 2].min(), P[necks, 2].max())
me.attributes.new('idx', 'INT', 'POINT').data.foreach_set('value', np.arange(n, dtype=np.int32))
def piece(q, name):
    m = me.copy(); m.name = name; b = bmesh.new(); b.from_mesh(m); b.faces.ensure_lookup_table()
    bmesh.ops.delete(b, geom=[f for f in b.faces if fp[f.index] != q], context='FACES')
    bmesh.ops.delete(b, geom=[v for v in b.verts if not v.link_faces], context='VERTS')
    lid = 0
    if q == 0:       # looking down in first person (your own head is hidden) you see fur, not the inside
        i_ = b.verts.layers.int['idx']; rim = [e for e in b.edges if e.is_boundary and all(necks[v[i_]] for v in e.verts)]
        r = bmesh.ops.holes_fill(b, edges=rim, sides=0); fs = r['faces']; lid = len(fs)
        for f in fs:
            for l in f.loops:
                o_ = next(x for x in l.vert.link_loops if x.face not in fs)
                for lay in list(b.loops.layers.uv.values()) + list(b.loops.layers.float_color.values()) + list(b.loops.layers.color.values()): 
                    l[lay] = o_[lay]
        bmesh.ops.split(b, geom=fs)
        ins = bmesh.ops.inset_region(b, faces=[f for f in b.faces if len(f.verts) > 20], thickness=.012, use_boundary=True, use_even_offset=False)
        for v in max(b.faces, key=lambda f: len(f.verts)).verts: v.co.z += .004   # (a little up into the head: flat or sunk it came out through the chin)
        bmesh.ops.triangulate(b, faces=[f for f in b.faces if len(f.verts) > 3])
    b.to_mesh(m); b.free()
    ix = np.empty(len(m.vertices), np.int32); m.attributes['idx'].data.foreach_get('value', ix)
    nor = N[ix]
    print(name, len(m.vertices), 'lid', lid)
    m.attributes.remove(m.attributes['idx']); m.attributes.remove(m.attributes['_PART'])
    if q != 1: m.attributes.remove(m.attributes['_JAW'])
    if q > 1: m.uv_layers.remove(m.uv_layers[0])
    m.normals_split_custom_set_from_vertices(nor.tolist())
    o = U.copy(); o.data = m; o.name = name; bpy.context.collection.objects.link(o)
    o.vertex_groups.clear()
    if q == 1:
        o.parent = None; [o.modifiers.remove(x) for x in list(o.modifiers)]
    else:
        for g in groups: o.vertex_groups.new(name=g)
        for i, k in enumerate(ix):
            for g in np.nonzero(W[k])[0]: o.vertex_groups[int(g)].add([i], float(W[k, g]), 'REPLACE')
    return o
U.name = 'onepiece'; me.name = 'onepiece'
new = [piece(q, 'SM_ApePlayer_' + k) for k, q in PART.items()]
for c_, m in eyes.items(): c_.parent = new[1]; c_.matrix_parent_inverse.identity(); c_.matrix_world = m
bpy.data.objects.remove(U)
for o in bpy.data.objects: o.hide_set(False); o.select_set(not o.name.startswith('Icosphere'))
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_attributes=True, export_vertex_color='ACTIVE', export_normals=True, export_skins=True, export_apply=False, export_animations=False, export_yup=True)
lo = round(float(P[necks, 2].max()) + .0005 - INFO['eyes'][1], 5)
print('json head.neckSkin', [lo, INFO['head']['neckSkin'][1]], 'was', INFO['head']['neckSkin'])

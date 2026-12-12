"""Build the ape dummies (and the torn bodies of players on the monster map) from Shady's own player
model (he made it with Tripo) with headless Blender.

    python3 -I tools/blender/build_dummy_shady.py "<Shady's player>.glb"

Writes 03-ape-gore-playground/assets/ape-dummy.glb + .json in the layout build_ape.py made them (the game
loads it the same way) and refits the organs to his body (assets/ape-organs.glb). His model gets the same
treatment as for the player (see build_player_shady.py: turned and scaled to our size, our colours, our big
eyes, our tuft and three-finger hands, here balled into fists) with his own smile kept closed, and:
  - his arms are posed like a resting ape's: hanging out and forward, elbows a little bent, knuckles on
    the floor beside his round base (his arms are longer than he is tall: hanging straight they would go
    through the floor);
  - the one body is cut into the ten rippable parts with planes (down the middle; neck, shoulders,
    elbows, wrists), so neighbouring parts share their edge exactly and the cuts don't show; which part
    each face goes to comes from his own skin weights away from the cuts;
  - each cut's outline (the exact section of the mesh in that plane) goes to the .json, with the torso's
    cavity and the skull's opening, for the game's flesh caps, and the shoulder, elbow and wrist caps get a
    pivot (the joint itself: those cuts are a little way along the limb) for the ragdoll;
  - the organs (Z-Anatomy, fitted to the SDF ape by build_organs.py) are warped into his torso and skull
    and kept clear of his skin.
"""
import bpy, bmesh, sys, os, json, math, re, subprocess
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import build_player_shady as PS   # reads his model's path from sys.argv[1]
import build_ape as BA
import ape_sdf
from ape_sdf import Ape

OUT_DIR = os.environ.get('OUT_DIR', BA.OUT_DIR)
ORGANS_SRC = os.environ.get('ORGANS_SRC')   # the SDF-fitted organs (default: from git, as build_organs.py made them)
ORGANS_REV = '4a6c73d'
ARM_OUT, ARM_BEND = float(os.environ.get('ARM_OUT', 34)), float(os.environ.get('ARM_BEND', 60))   # degrees: arms out from vertical (seen from the front), elbows bent forward
BODY_TRIS = 11000                # his body and head (before the cuts); the fists and tuft come on top
FIST_TRIS = 1600
NECK_Z = PS.NECK_Z
WRIST_AT = -0.05                 # the wrist cut: 5 cm up his arm from the wrist joint, inside our fist's fur cuff

def log(*a): print('[dummy]', *a, flush=True)

def arm_pose(be):
    """Upper arm and forearm directions (our frame) for a forward lean of be (radians)."""
    al, bd = math.radians(ARM_OUT), math.radians(ARM_BEND)
    pose = {}
    for s in (-1, 1):
        du = np.array([s * math.sin(al) * math.cos(be), math.sin(be), -math.cos(al) * math.cos(be)])
        ax = np.cross(du, [0.0, 1.0, 0.0]); ax /= np.linalg.norm(ax)
        df = du * math.cos(bd) + np.cross(ax, du) * math.sin(bd)   # du turned toward the front
        pose[s] = (du, df)
    return pose

def pick_pose(ape):
    """The forward lean that puts the fists' knuckles on the floor (z = his base, 0)."""
    BA.reset()
    his, J = PS.load_his()
    L1 = {s: np.linalg.norm(J[s]['elbow'] - J[s]['shoulder']) for s in (-1, 1)}
    L2 = {s: np.linalg.norm(J[s]['wrist'] - J[s]['elbow']) for s in (-1, 1)}
    P = np.array([v.co[:] for v in his.data.vertices])
    base = float(P[np.abs(P[:, 0]) < 0.12][:, 2].min())
    # the fist's points (in the SDF ape's frame), from its primitives
    s = 1
    A = ape.arms[s]
    names = [p[0] for p in ape.prims if p[0].startswith((f'palm{s}', f'index{s}_', f'big{s}_', f'thumb{s}_'))]
    sub = __import__('build_player').subset(ape, names)
    lo, hi = A['grip'][0] - 0.15, A['grip'][0] + 0.15
    g = np.stack(np.meshgrid(*[np.linspace(lo[i], hi[i], 60) for i in range(3)], indexing='ij'), -1).reshape(-1, 3)
    pts = g[sub.eval(g) < 0]
    ours = (A['wrist'] - A['elbow']) / np.linalg.norm(A['wrist'] - A['elbow'])
    best = None
    for be in np.radians(np.arange(0, 70, 0.5)):
        du, df = arm_pose(be)[s]
        W = J[s]['shoulder'] + L1[s] * du + L2[s] * df
        R3 = np.array(Vector(ours).rotation_difference(Vector(df)).to_matrix())
        low = float(((pts - A['wrist']) * PS.HAND_S @ R3.T + W)[:, 2].min())
        if best is None or abs(low - base) < abs(best[1] - base): best = (be, low)
    log('base', round(base, 3), 'arm', round(L1[s], 3), round(L2[s], 3), 'lean', round(math.degrees(best[0]), 1), 'fist bottom', round(best[1], 3))
    return best[0]

def kinds_from_weights(ob):
    """Per vertex: which part his skin weights give it (torso, upperarm, forearm, hand, head)."""
    me = ob.data
    names = {g.index: g.name for g in ob.vertex_groups}
    def kind(n):
        if n == 'OUR_HAND': return 'hand'
        if n == 'OUR_TUFT' or n in ('Head', 'FacialBone', 'L_Eye', 'R_Eye'): return 'head'
        if re.match(r'[LR]_(Hand|Pinky|Ring|Mid|Index|Thumb)', n): return 'hand'
        if re.match(r'[LR]_(Forearm|ElbowShare)', n): return 'forearm'
        if re.match(r'[LR]_Upperarm', n): return 'upperarm'
        return 'torso'
    out = []
    for v in me.vertices:
        w = {}
        for g in v.groups: w[kind(names[g.group])] = w.get(kind(names[g.group]), 0) + g.weight
        out.append(max(w, key=w.get) if w else 'torso')
    return np.array(out, object)

def joints_for(arms, neck_y):
    """Cut planes: point, unit normal toward the part that comes off, and region radius (as build_ape.dummy_joints)."""
    J = {'neck': dict(p=np.array([0.0, neck_y, NECK_Z]), n=np.array([0.0, 0.0, 1.0]), r=0.24)}
    for s in (-1, 1):
        A = arms[s]; side = 'L' if s < 0 else 'R'
        du = A['elbow'] - A['shoulder']; du = du / np.linalg.norm(du)
        df = A['wrist'] - A['elbow']; df = df / np.linalg.norm(df)
        ne = du + df; ne /= np.linalg.norm(ne)
        J[f'shoulder_{side}'] = dict(p=A['shoulder'] + du * 0.15, n=du, r=0.2)   # r: only for the caps' search
        J[f'elbow_{side}'] = dict(p=A['elbow'], n=ne, r=0.2)
        J[f'wrist_{side}'] = dict(p=A['wrist'] + df * WRIST_AT, n=df, r=0.16)
    return J

def mesh_section(ob):
    """section(p, u, v, half): the inside of the (closed) mesh in that plane, in (u, v), as a shapely shape:
    the union of every loop the plane cuts (overlapping shells, like the fist's cuff round his forearm, merge)."""
    from shapely.geometry import LineString, box
    from shapely.ops import unary_union, polygonize
    src = bmesh.new(); src.from_mesh(ob.data)
    def section(p, u, v, half=0.7, step=None):
        p, u, v = (np.asarray(a, float) for a in (p, u, v))
        n = np.cross(u, v)
        bm = src.copy()
        res = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=Vector(p), plane_no=Vector(n), dist=1e-7)
        segs = []
        for e in res['geom_cut']:
            if not isinstance(e, bmesh.types.BMEdge): continue
            a, b = (np.array(x.co) - p for x in e.verts)
            if abs(a @ n) > 1e-5 or abs(b @ n) > 1e-5: continue
            segs.append(LineString([(a @ u, a @ v), (b @ u, b @ v)]))
        bm.free()
        if not segs: return box(0, 0, 0, 0)
        polys = [g.buffer(0) for g in polygonize(unary_union(segs))]
        shape = unary_union([g for g in polys if g.area > 1e-6])
        return shape.intersection(box(-half, -half, half, half))
    return section

SLAB = 0.05   # a joint's cut reaches this far either side of its plane, inside the part's section there

def joint_regions(J, section):
    """For each joint: its section in the plane (the polygon round the joint's point, grown 1 cm) and a test
    for whether a point is next to the cut (within SLAB of the plane and inside that polygon)."""
    from shapely.geometry import Point
    from shapely import contains_xy
    out = {}
    for k, j in J.items():
        n = j['n']
        u = np.cross(n, [0, 0, 1.0]) if abs(n[2]) < 0.9 else np.cross(n, [0, 1.0, 0]); u /= np.linalg.norm(u)
        v = np.cross(n, u)
        S = section(j['p'], u, v, half=0.4)
        polys = BA_polys(S)
        poly = min(polys, key=lambda g: g.distance(Point(0, 0))).buffer(0.01)
        def near(c, j=j, u=u, v=v, poly=poly):
            c = np.atleast_2d(c); q = c - j['p']; d = q @ j['n']
            return (np.abs(d) < SLAB) & contains_xy(poly, q @ u, q @ v)
        out[k] = dict(near=near, poly=poly, u=u, v=v)
        log(k, 'section', round(poly.area, 4), 'm2, bounds', np.round(poly.bounds, 3).tolist())
    return out

def cut_and_split(ob, J, kinds, R):
    """Planar cuts, then each face to its part; returns {part: object}. R: joint_regions."""
    bm = bmesh.new(); bm.from_mesh(ob.data)
    kl = bm.verts.layers.int.new('kind')
    order = ['torso', 'upperarm', 'forearm', 'hand', 'head']
    arm_kinds = ('upperarm', 'forearm', 'hand')
    for v, k in zip(bm.verts, kinds): v[kl] = order.index(k)
    def cut(p, n, region=None):
        faces = [f for f in bm.faces if region is None or region(np.array(f.calc_center_median()))[0]]
        geom = list({e for f in faces for e in f.edges}) + list({v for f in faces for v in f.verts}) + faces
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=Vector(p), plane_no=Vector(n), dist=1e-6)
    cut((0, 0, 0), (1, 0, 0))
    for name, j in J.items():
        # the region a little wider than the cut's own, so every face the plane crosses is in it
        cut(j['p'], j['n'], lambda c, j=j, r=R[name]: np.array([abs((c - j['p']) @ j['n']) < SLAB + 0.02]) & r['near'](c - j['n'] * ((c - j['p']) @ j['n'])))
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.faces.ensure_lookup_table()
    piece = []
    for f in bm.faces:
        c = np.array(f.calc_center_median())
        ks = [order[v[kl]] for v in f.verts]; k = max(set(ks), key=ks.count)
        side = 'L' if c[0] < 0 else 'R'
        js = J[f'shoulder_{side}']
        d_sh = (c - js['p']) @ js['n']
        # next to the shoulder cut the plane decides; elsewhere his weights say whether it is arm at all,
        # and the plane still keeps arm-weighted faces on the body's side with the torso
        on_arm = d_sh > 0 if (R[f'shoulder_{side}']['near'](c)[0] or k in arm_kinds) else False
        if on_arm:
            if (c - J[f'wrist_{side}']['p']) @ J[f'wrist_{side}']['n'] > 0: name = f'hand_{side}'
            elif (c - J[f'elbow_{side}']['p']) @ J[f'elbow_{side}']['n'] > 0: name = f'forearm_{side}'
            else: name = f'upperarm_{side}'
        else:
            name = f'head_{side}' if c[2] > NECK_Z else f'torso_{side}'
        piece.append(name)
    piece = np.array(piece, object)
    # stray islands (a few faces cut off from their part) join the neighbouring part they share most edges with
    for _ in range(4):
        changed = 0
        for pn in sorted(set(piece)):
            seen, comps = set(), []
            for f in bm.faces:
                if piece[f.index] != pn or f.index in seen: continue
                comp, stack = [], [f]; seen.add(f.index)
                while stack:
                    g = stack.pop(); comp.append(g)
                    for e in g.edges:
                        for h in e.link_faces:
                            if h.index not in seen and piece[h.index] == pn: seen.add(h.index); stack.append(h)
                comps.append(comp)
            comps.sort(key=len, reverse=True)
            for comp in comps[1:]:
                if len(comp) > 0.2 * len(comps[0]): continue   # a real second shell (the tuft on the head, the fist's cuff)
                ids = {g.index for g in comp}; votes = {}
                for g in comp:
                    for e in g.edges:
                        for h in e.link_faces:
                            if h.index not in ids: votes[piece[h.index]] = votes.get(piece[h.index], 0) + 1
                if votes:
                    to = max(votes, key=votes.get)
                    for g in comp: piece[g.index] = to
                    changed += 1
        if not changed: break
    tmp = bpy.data.meshes.new('cut'); bm.to_mesh(tmp); bm.free()
    objs = {}
    for pn in sorted(set(piece)):
        b2 = bmesh.new(); b2.from_mesh(tmp); b2.faces.ensure_lookup_table()
        bmesh.ops.delete(b2, geom=[f for f in b2.faces if piece[f.index] != pn], context='FACES')
        bmesh.ops.delete(b2, geom=[v for v in b2.verts if not v.link_faces], context='VERTS')
        me = bpy.data.meshes.new('SM_ApeDummy_' + pn); b2.to_mesh(me); b2.free()
        for m in ob.data.materials: me.materials.append(m)
        for pg in me.polygons: pg.use_smooth = True
        objs[pn] = BA.link(bpy.data.objects.new('SM_ApeDummy_' + pn, me))
    bpy.data.meshes.remove(tmp)
    return objs

def check_seams(objs, J, skin):
    """Every open edge of a part should lie on one of the cut planes (else the game shows a hole there);
    open edges deep inside his skin (the tuft's trimmed base) don't show."""
    planes = [(np.array([0, 0, 0.0]), np.array([1, 0, 0.0]))] + [(j['p'], j['n']) for j in J.values()]
    bad = {}
    for pn, o in objs.items():
        bm = bmesh.new(); bm.from_mesh(o.data)
        n = 0
        for e in bm.edges:
            if not e.is_boundary: continue
            c = (np.array(e.verts[0].co) + np.array(e.verts[1].co)) / 2
            if min(abs((c - p) @ nn) for p, nn in planes) <= 0.002: continue
            loc, nrm, _, _ = skin.find_nearest(Vector(c))
            if -(Vector(c) - loc).dot(nrm) < 0.003: n += 1
        bm.free()
        if n: bad[pn] = n
    log('open edges off the cut planes', bad or 'none')
    return bad

# ---------------------------------------------------------------- organs into his body
def bvh_of(objs):
    bm = bmesh.new()
    for o in objs:
        m = o.data.copy(); m.transform(o.matrix_world); bm.from_mesh(m); bpy.data.meshes.remove(m)
    t = BVHTree.FromBMesh(bm); bm.free()
    return t

def ray_len(hit_fn, c, d, maxd=0.6):
    return hit_fn(np.asarray(c, float), np.asarray(d, float) / np.linalg.norm(d), maxd)

def sdf_hit(f):
    ts = np.linspace(0, 0.6, 1201)
    def hit(c, d, maxd):
        v = f(c + ts[:, None] * d); i = int(np.argmax(v > 0))
        return float(ts[i]) if v[i] > 0 else np.nan
    return hit

def bvh_hit(t):
    def hit(c, d, maxd):
        h = t.ray_cast(Vector(c), Vector(d), maxd)
        return float(h[3]) if h[0] is not None else np.nan
    return hit

def fill(a):
    a = np.asarray(a, float); ok = ~np.isnan(a)
    a = np.interp(np.arange(len(a)), np.where(ok)[0], a[ok])
    k = np.ones(5) / 5
    return np.convolve(np.pad(a, 2, mode='edge'), k, mode='valid')

def torso_warp(sdf_f, base_s, neck_s, his_hit, base_h):
    """Maps points of the SDF ape's torso into his: height scaled base..neck onto base..neck, and at each
    height the front, back and sides scaled from the SDF's torso to his (both measured with rays from the
    torso's middle line)."""
    zs = np.arange(base_s + 0.03, neck_s - 0.005, 0.01)
    zmap = lambda z: base_h + (z - base_s) * (NECK_Z - base_h) / (neck_s - base_s)
    prof = {}
    for key, hit, zz in (('s', sdf_hit(sdf_f), zs), ('h', his_hit, zmap(zs))):
        F, B, R_, L_, M = [], [], [], [], []
        for z in zz:
            f = ray_len(hit, (0, 0, z), (0, 1, 0)); b = ray_len(hit, (0, 0, z), (0, -1, 0))
            m = (f - b) / 2 if not (np.isnan(f) or np.isnan(b)) else 0.0
            F.append(f - m); B.append(b + m); M.append(m)
            R_.append(ray_len(hit, (0, m, z), (1, 0, 0))); L_.append(ray_len(hit, (0, m, z), (-1, 0, 0)))
        prof[key] = [fill(a) for a in (F, B, R_, L_, M)]
    (Fs, Bs, Rs, Ls, Ms), (Fh, Bh, Rh, Lh, Mh) = prof['s'], prof['h']
    # at the shoulders the sideways rays run on out along the arm: no side wider than the belly's
    lo = len(zs) // 2
    for a_h, a_s in ((Rh, Rs), (Lh, Ls)):
        cap_ = 1.05 * float(np.median(a_h[:lo] / a_s[:lo]))
        a_h[:] = np.minimum(a_h, a_s * cap_)
    log('torso fit: front x', np.round(Fh / Fs, 2)[::8].tolist(), 'side x', np.round(Rh / Rs, 2)[::8].tolist())
    def warp(P):
        P = np.asarray(P, float); x, y, z = P.T
        I = lambda a: np.interp(z, zs, a)
        ms, mh = I(Ms), I(Mh)
        yf = np.where(y > ms, I(Fh) / I(Fs), I(Bh) / I(Bs))
        xf = np.where(x > 0, I(Rh) / I(Rs), I(Lh) / I(Ls))
        return np.stack([x * xf, mh + (y - ms) * yf, zmap(z)], axis=1)
    return warp

def head_warp(sdf_f, c_s, neck_s, his_hit, c_h):
    """Maps the SDF ape's skull onto his: each half axis scaled by how far his skull reaches from its middle
    against the SDF ape's (sideways rays aimed a little up, over the ears)."""
    dirs = {'+x': (1, 0, 0.6), '-x': (-1, 0, 0.6), '+y': (0, 1, 0.35), '-y': (0, -1, 0), '+z': (0, 0, 1)}
    k = {}
    for name, d in dirs.items():
        a, b = ray_len(sdf_hit(sdf_f), c_s, d), ray_len(his_hit, c_h, d)
        k[name] = b / a
    k['-z'] = (c_h[2] - NECK_Z) / (c_s[2] - neck_s)
    log('skull fit', {n: round(v, 2) for n, v in k.items()})
    def warp(P):
        q = np.asarray(P, float) - c_s
        sx = np.where(q[:, 0] > 0, k['+x'], k['-x']); sy = np.where(q[:, 1] > 0, k['+y'], k['-y']); sz = np.where(q[:, 2] > 0, k['+z'], k['-z'])
        return c_h + q * np.stack([sx, sy, sz], axis=1)
    return warp

def push_inside(P, bvh, margin):
    """Points closer than margin to the skin (or outside it) move in to margin under it."""
    P = np.array(P, float); moved = 0; worst = 0.0
    for i, p in enumerate(P):
        loc, nrm, _, dist = bvh.find_nearest(Vector(p))
        if loc is None: continue
        depth = -(Vector(p) - loc).dot(nrm)   # > 0 inside
        if depth < margin:
            worst = max(worst, margin - depth); P[i] = np.array(loc - nrm * margin); moved += 1
    return P, moved, worst

def fit_organs(objs, ape, head_c_h, body_bvh):
    src = ORGANS_SRC
    if not src:
        src = '/tmp/ape-organs-sdf.glb'
        with open(src, 'wb') as f:
            f.write(subprocess.check_output(['git', '-C', REPO, 'show', f'{ORGANS_REV}:03-ape-gore-playground/assets/ape-organs.glb']))
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=src)
    orgs = [o for o in bpy.data.objects if o not in before and o.type == 'MESH']
    for o in orgs:
        o.data.transform(o.matrix_world); o.parent = None; o.matrix_world = Matrix.Identity(4)
    for o in [o for o in bpy.data.objects if o not in before and o.type != 'MESH']: bpy.data.objects.remove(o)
    import build_player as BP
    trunk = BP.subset(ape, ['hips', 'belly', 'chest', 'shoulder-1', 'shoulder1', 'neck'])
    neck_s = ape.arms[1]['shoulder'][2] + 0.015 + 0.095   # build_ape.dummy_joints' neck plane
    torso_bvh = bvh_of([objs['torso_L'], objs['torso_R']])   # rays at the shoulders' height go out through the cut (no hit)
    base_h = min(v.co.z for o in (objs['torso_L'], objs['torso_R']) for v in o.data.vertices)
    tw = torso_warp(trunk.eval, 0.0, neck_s, bvh_hit(torso_bvh), base_h)
    head_s = BP.subset(ape, ['cranium', 'muzzle', 'chin', 'ear-1', 'ear1'])
    c_s = ape.head_center + np.array([0, -0.01 * ape_sdf.HEAD_SCALE, 0])
    hw = head_warp(head_s.eval, c_s, neck_s, bvh_hit(body_bvh), head_c_h)
    for o in orgs:
        head = bool(re.search('brain|cerebellum', o.name))
        P = np.array([v.co[:] for v in o.data.vertices])
        Q = (hw if head else tw)(P)
        Q, moved, worst = push_inside(Q, body_bvh, 0.008 if head else 0.012)
        o.data.vertices.foreach_set('co', Q.ravel().astype(np.float32)); o.data.update()
        log(f'  {o.name:26s} {len(o.data.polygons):5d} tris  z {Q[:, 2].min():.3f}..{Q[:, 2].max():.3f}' + (f'  {moved} verts moved in (up to {worst * 100:.1f} cm)' if moved else ''))
    return orgs

def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    ape = Ape('dummy')
    be = pick_pose(ape)
    BA.reset(); BA.MATS.clear()
    his, J0 = PS.load_his(pose=arm_pose(be), keep_groups=True)
    eye_c, eye_z = PS.find_eyes(his)
    g, b = PS.tone_his(his, eye_z)
    if PS.HIS: PS.tone_map(his)   # (the same map as the player's: the same UVs)
    PS.set_tone(his, g, b)
    arms, hands, _ = PS.fit_hands(his, J0, ape, tris=FIST_TRIS)
    PS.cap(his)   # his wrist ends (inside the cuffs) and the small holes in his model
    n0 = len(his.data.polygons)
    bpy.context.view_layer.objects.active = his
    dec = his.modifiers.new('decimate', 'DECIMATE'); dec.ratio = min(1.0, BODY_TRIS / n0)
    bpy.ops.object.modifier_apply(modifier=dec.name)
    log('his mesh', n0, '->', len(his.data.polygons), 'tris')
    body_bvh = bvh_of([his])   # his closed skin alone: the organs are fitted inside it
    if not PS.HIS:   # (his design has no tuft)
        PS.add_tuft(his, ape)
        # the tuft's base sits deep in his skull: that part goes (it would show as a lump of fur round the brain)
        bm = bmesh.new(); bm.from_mesh(his.data)
        dl = bm.verts.layers.deform.active
        def buried(f):
            c = f.calc_center_median(); loc, nrm, _, _ = body_bvh.find_nearest(c)
            return all(len(v[dl]) == 0 for v in f.verts) and -(c - loc).dot(nrm) > 0.004
        gone = [f for f in bm.faces if buried(f)]
        bmesh.ops.delete(bm, geom=gone, context='FACES')
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        bm.to_mesh(his.data); bm.free()
        log('tuft: dropped', len(gone), 'faces inside his skull')
    for h in hands.values():
        h.vertex_groups.new(name='OUR_HAND').add(list(range(len(h.data.vertices))), 1.0, 'REPLACE')
    bpy.ops.object.select_all(action='DESELECT')
    for o in (his, *hands.values()): o.select_set(True)
    bpy.context.view_layer.objects.active = his
    bpy.ops.object.join()
    his.name = his.data.name = 'SM_ApeDummy'
    kinds = kinds_from_weights(his)
    section = mesh_section(his)
    # the neck's middle (front to back) at the cut
    S = section(np.array([0.0, 0.0, NECK_Z]), np.array([1.0, 0, 0]), np.array([0, 1.0, 0]), half=0.3)
    neck = max(BA_polys(S), key=lambda g_: g_.area)
    neck_y = float(neck.centroid.y)
    log('neck section at', NECK_Z, 'centre y', round(neck_y, 3), 'bounds', np.round(neck.bounds, 3))
    J = joints_for(arms, neck_y)
    R = joint_regions(J, section)
    objs = cut_and_split(his, J, kinds, R)
    check_seams(objs, J, body_bvh)
    bpy.data.objects.remove(his)
    for o in objs.values():   # only the tone goes to the game
        o.vertex_groups.clear()
        if 'kind' in o.data.attributes: o.data.attributes.remove(o.data.attributes['kind'])
    log('parts', {k: len(o.data.polygons) for k, o in objs.items()})

    # ---- eyes: ours, at his (as on the player)
    for s in (-1, 1):
        c = eye_c[s].copy(); c[1] += 0.012 - PS.EYE_R + 0.005
        ape.points[f'eye{s}'] = c
    ape_sdf.EYE_R = PS.EYE_R
    PS.his_eyes()
    eyes = BA.add_eyes(ape, lambda side: objs[f'head_{side}'])

    # ---- his skull's middle (between the ears, level with the top of the eyes, halfway front to back)
    hit = bvh_hit(body_bvh)
    z0 = eye_z + 0.03
    f, b = ray_len(hit, (0, 0, z0), (0, 1, 0)), ray_len(hit, (0, 0, z0), (0, -1, 0))
    head_c = np.array([0.0, (f - b) / 2 - 0.02, z0])
    log('skull middle', np.round(head_c, 3))

    if not os.environ.get('NO_AO'):
        import bake_ao
        bake_ao.bake(list(objs.values()))
    orgs = fit_organs(objs, ape, head_c, body_bvh)
    brain = [o for o in orgs if 'brain_' in o.name]
    BP_ = np.concatenate([np.array([v.co[:] for v in o.data.vertices]) for o in brain])
    brain_c = (BP_.min(0) + BP_.max(0)) / 2

    # ---- flesh caps (the mesh's exact sections) and the json
    cy = float(np.mean([v.co.y for o in (objs['torso_L'], objs['torso_R']) for v in o.data.vertices]))
    meta = {'pieces': {}, 'joints': {k: {'p': j['p'].tolist(), 'n': j['n'].tolist()} for k, j in J.items()}}
    for pn, o in objs.items():
        cen = np.mean([v.co[:] for v in o.data.vertices], axis=0)
        meta['pieces'][pn] = {'center': cen.tolist(), 'tris': len(o.data.polygons), 'caps': []}
    for cap in BA.make_caps(ape, J, section=section, mid_p=(0.0, cy, 0.45), brain_center=brain_c, centroid_bones=True, cavity_inset=0.035):
        pn = cap.pop('piece'); s_ = -1 if pn.endswith('_L') else 1
        # where the ragdoll turns the joint: the joint itself (the shoulder and wrist cuts are off it, along the limb)
        if cap['joint'] in ('shoulder', 'elbow', 'wrist'): cap['pivot'] = np.asarray(arms[s_][cap['joint']], float).tolist()
        elif cap['joint'] == 'neck': cap['pivot'] = J['neck']['p'].tolist()
        meta['pieces'][pn]['caps'].append(cap)
    meta['eyes'] = {('L' if s < 0 else 'R'): ape.points[f'eye{s}'].tolist() for s in (-1, 1)}
    meta['mouth'] = [0.0, float(eye_c[1][1]) + 0.04, PS.SLIT_Z]
    meta['jaw_hinge'] = [0.0, float(eye_c[1][1]) - 0.081, PS.SLIT_Z]
    meta['head_center'] = head_c.tolist()
    meta['arms'] = {('L' if s < 0 else 'R'): {k: np.asarray(arms[s][k]).tolist() for k in ('shoulder', 'elbow', 'wrist')} for s in (-1, 1)}
    meta['source'] = 'Shady (made with Tripo)'

    BA.export_glb(list(objs.values()) + eyes, os.path.join(OUT_DIR, 'ape-dummy.glb'), texcoords=PS.HIS)
    with open(os.path.join(OUT_DIR, 'ape-dummy.json'), 'w') as fh:
        json.dump(BA.convert_meta(meta), fh, separators=(',', ':'))
    bpy.ops.object.select_all(action='DESELECT')
    for o in orgs: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT_DIR, 'ape-organs.glb'), export_format='GLB', use_selection=True, export_yup=True,
                              export_apply=True, export_normals=True, export_materials='EXPORT', export_texcoords=False)
    log('caps', {k: [(c['joint'], len(c['outline']), len(c['holes'])) for c in v['caps']] for k, v in meta['pieces'].items()})
    log('tris', sum(v['tris'] for v in meta['pieces'].values()), {k: v['tris'] for k, v in meta['pieces'].items()})
    log('wrote', OUT_DIR, {f: os.path.getsize(os.path.join(OUT_DIR, f)) for f in ('ape-dummy.glb', 'ape-dummy.json', 'ape-organs.glb')})
    if os.environ.get('SAVE_BLEND'): bpy.ops.wm.save_as_mainfile(filepath=os.environ['SAVE_BLEND'])

def BA_polys(g):
    return [g] if g.geom_type == 'Polygon' else [x for x in getattr(g, 'geoms', []) if x.geom_type == 'Polygon']

if __name__ == '__main__':
    main()

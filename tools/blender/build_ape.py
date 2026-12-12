"""Build the ape assets for 03-ape-gore-playground with headless Blender (pip install bpy).

    python3 tools/blender/build_ape.py            # writes 03-ape-gore-playground/assets/ape-dummy.glb (+ .json)

The dummy ape is one seamless body (a smooth union of rounded shapes, see ape_sdf.py) that is then
cut into rippable pieces: head and torso (each split down the middle), and on each side the upper
arm, forearm and hand. Every cut is planar; the cut outlines go to the .json so the game can close
them with its layered flesh caps.
Naming follows the repo's Blender skills: SM_ for meshes, MAT_ for materials.
The game's dummy is now made from Shady's model by build_dummy_shady.py (which uses make_caps, add_eyes and
the helpers here); running this script overwrites it with this SDF ape.
"""
import bpy, bmesh, sys, os, json, math, time
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
from ape_sdf import Ape
from mesh_sdf import mesh_sdf

OUT_DIR = os.path.join(REPO, '03-ape-gore-playground', 'assets')
STEP = float(os.environ.get('APE_STEP', '0.004'))
TARGET_TRIS = int(os.environ.get('APE_TRIS', '11000'))

def log(*a):
    print('[build_ape]', *a, flush=True)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def link(ob):
    bpy.context.scene.collection.objects.link(ob)
    return ob

def mesh_object(name, verts, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.update()
    return link(bpy.data.objects.new(name, me))

def apply_modifiers(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    old = ob.data
    ob.modifiers.clear()
    ob.data = me
    bpy.data.meshes.remove(old)

MATS = {}
def material(name, rgb, rough=0.8):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*rgb, 1.0)
    bsdf.inputs['Roughness'].default_value = rough
    MATS[name] = m
    return m

BODY_MAT = ('MAT_Ape_Body', (0.42, 0.3, 0.22))
# m of signed distance mapped onto 0..1 (0.5 = the patch edge) for skin and mouth. The skin range is wide so the
# value stays linear across even the biggest triangles: the edge the game draws at 0.5 is then smooth, not jagged
TONE_RANGE = (0.15, 0.03)

def body_mesh(ape, lo, hi, name):
    t = time.time()
    v, f = mesh_sdf(ape, lo, hi, STEP)
    log(name, 'marching cubes', len(v), 'verts', len(f), 'tris', f'{time.time() - t:.1f}s')
    ob = mesh_object(name, v, f)
    bm = bmesh.new(); bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=STEP * 0.05)
    bm.to_mesh(ob.data); bm.free()
    # light smoothing first (marching-cube stair steps), then collapse to the triangle budget
    sm = ob.modifiers.new('smooth', 'CORRECTIVE_SMOOTH'); sm.iterations = 4; sm.factor = 0.5; sm.use_only_smooth = True
    dec = ob.modifiers.new('decimate', 'DECIMATE'); dec.ratio = min(1.0, TARGET_TRIS / max(1, len(f)))
    apply_modifiers(ob)
    for p in ob.data.polygons:
        p.use_smooth = True
    log(name, 'decimated to', len(ob.data.polygons), 'tris')
    return ob

def assign_tone(ob, ape):
    """One body material; the colour patches go in a vertex colour (R = ambient occlusion, filled in by
    bake_ao, G = skin, B = mouth, each a signed distance with 0.5 on the patch edge). The game draws
    fur, skin and mouth from it with crisp edges."""
    me = ob.data
    me.materials.clear()
    me.materials.append(material(*BODY_MAT))
    for p in me.polygons:
        p.material_index = 0
    pts = np.array([v.co[:] for v in me.vertices])
    skin, mouth = ape.tone(pts) if len(pts) else (np.zeros(0), np.zeros(0))
    g = np.clip(0.5 - skin / TONE_RANGE[0], 0, 1)
    b = np.clip(0.5 - mouth / TONE_RANGE[1], 0, 1)
    for n in [a.name for a in me.color_attributes]:
        me.color_attributes.remove(me.color_attributes[n])
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    cols = np.stack([np.ones(len(pts)), g, b, np.ones(len(pts))], axis=1).astype(np.float32)
    ca.data.foreach_set('color', cols.ravel())
    me.color_attributes.active_color = ca
    me.attributes.default_color_name = 'Col'

def owner(ape, pts):
    """Name of the closest additive primitive for each point."""
    best = np.full(len(pts), np.inf); who = np.empty(len(pts), object)
    for name, tag, fn, k in ape.prims:
        d = np.abs(fn(pts))
        m = d < best; best[m] = d[m]; who[m] = name
    return who

# ---------------------------------------------------------------- dummy pieces
def dummy_joints(ape):
    """Cut planes: point, unit normal pointing toward the part that comes off, and region radius."""
    J = {}
    sh = ape.arms[1]['shoulder'][2]
    J['neck'] = dict(p=np.array([0.0, 0.0, sh + 0.095]), n=np.array([0.0, 0.0, 1.0]), r=0.13)
    for s in (-1, 1):
        A = ape.arms[s]
        side = 'L' if s < 0 else 'R'
        du = A['elbow'] - A['shoulder']; du /= np.linalg.norm(du)
        df = A['wrist'] - A['elbow']; df /= np.linalg.norm(df)
        J[f'shoulder_{side}'] = dict(p=A['shoulder'] + du * 0.12, n=du, r=0.11)
        ne = du + df; ne /= np.linalg.norm(ne)
        J[f'elbow_{side}'] = dict(p=A['elbow'], n=ne, r=0.09)
        J[f'wrist_{side}'] = dict(p=A['wrist'] + df * 0.005, n=df, r=0.075)
    return J

def build_dummy():
    ape = Ape('dummy')
    ob = body_mesh(ape, (-0.72, -0.26, -0.06), (0.72, 0.4, 1.16), 'SM_ApeDummy')   # room for the fists out at the sides
    J = dummy_joints(ape)
    bm = bmesh.new(); bm.from_mesh(ob.data)
    # 1) planar cuts: the middle line through everything, joints only inside their own region
    def cut(p, n, region=None):
        faces = [f for f in bm.faces if region is None or (Vector(f.calc_center_median()) - Vector(p)).length < region]
        geom = list({e for f in faces for e in f.edges}) + list({v for f in faces for v in f.verts}) + faces
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=Vector(p), plane_no=Vector(n), dist=1e-5)
    cut((0, 0, 0), (1, 0, 0))
    for name, j in J.items():
        cut(j['p'], j['n'], j['r'])
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(ob.data); bm.free()
    # 2) which piece each face belongs to
    me = ob.data
    centers = np.array([p.center[:] for p in me.polygons])
    own = owner(ape, centers)
    piece = np.empty(len(centers), object)
    head_prims = ape.head_prims
    for i, (c, o) in enumerate(zip(centers, own)):
        side = 'L' if c[0] < 0 else 'R'
        name = None
        # near a joint the cut plane decides; elsewhere the closest body shape does
        arm_side = None
        for sa in ('L', 'R'):
            j = J[f'shoulder_{sa}']
            if np.linalg.norm(c - j['p']) < j['r']:
                arm_side = sa if np.dot(c - j['p'], j['n']) > 0 else 'torso'
        if arm_side is None and o.startswith(('upper', 'fore', 'palm', 'wrist', 'index', 'big', 'thumb')):
            arm_side = 'L' if '-1' in o else 'R'
        if arm_side in ('L', 'R'):
            sa = arm_side
            if np.dot(c - J[f'wrist_{sa}']['p'], J[f'wrist_{sa}']['n']) > 0: name = f'hand_{sa}'
            elif np.dot(c - J[f'elbow_{sa}']['p'], J[f'elbow_{sa}']['n']) > 0: name = f'forearm_{sa}'
            else: name = f'upperarm_{sa}'
        if name is None:
            nk = J['neck']
            if c[2] > nk['p'][2] and (np.hypot(c[0], c[1]) < nk['r'] or o in head_prims):
                name = f'head_{side}'
            else:
                name = f'torso_{side}'
        piece[i] = name
    # stray islands (a few faces cut off from their piece) join the neighbouring piece they share most edges with
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    for _ in range(3):
        changed = 0
        for pn in sorted(set(piece)):
            faces = [f for f in bm.faces if piece[f.index] == pn]
            seen, comps = set(), []
            for f in faces:
                if f.index in seen: continue
                comp, stack = [], [f]; seen.add(f.index)
                while stack:
                    g = stack.pop(); comp.append(g)
                    for e in g.edges:
                        for h in e.link_faces:
                            if h.index not in seen and piece[h.index] == pn:
                                seen.add(h.index); stack.append(h)
                comps.append(comp)
            comps.sort(key=len, reverse=True)
            for comp in comps[1:]:
                votes = {}
                ids = {g.index for g in comp}
                for g in comp:
                    for e in g.edges:
                        for h in e.link_faces:
                            if h.index not in ids: votes[piece[h.index]] = votes.get(piece[h.index], 0) + 1
                if votes:
                    to = max(votes, key=votes.get)
                    for g in comp: piece[g.index] = to
                    changed += 1
        if not changed: break
    bm.free()
    # 3) split into objects
    pieces = sorted(set(piece))
    objs = {}
    for pn in pieces:
        bm = bmesh.new(); bm.from_mesh(me)
        bm.faces.ensure_lookup_table()
        kill = [f for f in bm.faces if piece[f.index] != pn]
        bmesh.ops.delete(bm, geom=kill, context='FACES')
        loose = [v for v in bm.verts if not v.link_faces]
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
        nme = bpy.data.meshes.new('SM_ApeDummy_' + pn)
        bm.to_mesh(nme); bm.free()
        for m in me.materials:
            nme.materials.append(m)
        o = link(bpy.data.objects.new('SM_ApeDummy_' + pn, nme))
        assign_tone(o, ape)
        objs[pn] = o
    bpy.data.objects.remove(ob)
    # 4) flesh caps: the exact section of the body in each cut plane (from the SDF, not the decimated mesh)
    meta = {'pieces': {}, 'joints': {k: {'p': j['p'].tolist(), 'n': j['n'].tolist()} for k, j in J.items()}}
    for pn, o in objs.items():
        cen = np.mean([v.co[:] for v in o.data.vertices], axis=0)
        meta['pieces'][pn] = {'center': cen.tolist(), 'tris': len(o.data.polygons), 'caps': []}
    for cap in make_caps(ape, J):
        meta['pieces'][cap.pop('piece')]['caps'].append(cap)
    meta['eyes'] = {('L' if s < 0 else 'R'): ape.points[f'eye{s}'].tolist() for s in (-1, 1)}
    meta['mouth'] = ape.points['mouth'].tolist()
    meta['jaw_hinge'] = ape.points['jaw_hinge'].tolist()
    meta['head_center'] = ape.head_center.tolist()
    meta['arms'] = {('L' if s < 0 else 'R'): {k: ape.arms[s][k].tolist() for k in ('shoulder', 'elbow', 'wrist')} for s in (-1, 1)}
    return objs, meta, ape

def make_caps(ape, J, section=None, mid_p=(0.0, 0.0, 0.55), brain_center=None, centroid_bones=False, cavity_inset=0.045):
    """Cut faces as 2D polygons (outline + holes) in each cut plane, for each piece on each side of it.
    section(p, u, v, half): the body's inside in that plane, in its (u, v) coordinates (default: from the SDF;
    build_dummy_shady.py passes the mesh's). mid_p: a point near the middle of the body on the x = 0 plane.
    centroid_bones: put the bones in the middle of each section (default: at the joint's point).
    cavity_inset: how far inside the torso's outline its cavity (the organs' opening) starts."""
    from skimage import measure
    from shapely.geometry import Polygon, Point, box
    from shapely.ops import unary_union
    def basis(n, up_hint):
        n = np.asarray(n, float); n = n / np.linalg.norm(n)
        u = np.asarray(up_hint, float); u = u - n * (u @ n); u /= np.linalg.norm(u)
        v = np.cross(n, u)
        return u, v, n
    def sdf_section(p, u, v, half=0.7, step=0.002):
        us = np.arange(-half, half + step, step)
        U, V = np.meshgrid(us, us, indexing='ij')
        P = p + U.reshape(-1, 1) * u + V.reshape(-1, 1) * v
        d = ape.eval(P).reshape(U.shape)
        inside, outside = [], []
        for c in measure.find_contours(d, 0.0):
            if len(c) < 8: continue
            pts = -half + c * step
            poly = Polygon(pts).buffer(0)
            if poly.is_empty or poly.area < 2e-5: continue
            rp = poly.representative_point()
            val = ape.eval((p + rp.x * u + rp.y * v)[None])[0]
            (inside if val < 0 else outside).append(poly)
        shape = unary_union(inside)
        if outside: shape = shape.difference(unary_union(outside))
        return shape
    def halfplane(p, u, v, q, m):
        """Points (in this plane's uv) where dot(P - q, m) < 0, as a big polygon."""
        a, b, c = u @ m, v @ m, (p - q) @ m
        n2 = np.hypot(a, b)
        if n2 < 1e-9:
            return box(-9, -9, 9, 9) if c < 0 else Polygon()
        a, b, c = a / n2, b / n2, c / n2
        # line a*u + b*v + c = 0; inside side has a*u + b*v + c < 0
        t = np.array([-b, a]); o = -c * np.array([a, b]); away = -np.array([a, b])
        pts = [o + t * 9, o - t * 9, o - t * 9 + away * 9, o + t * 9 + away * 9]
        return Polygon(pts)
    def polys(g):
        return [g] if g.geom_type == 'Polygon' else [x for x in getattr(g, 'geoms', []) if x.geom_type == 'Polygon']
    def emit(piece, joint, p, u, v, n, shape, holes_inset=None, bones=(), ring=False):
        out = []
        for poly in polys(shape):
            if poly.area < 4e-5: continue
            poly = poly.simplify(0.0015)
            holes = []
            if holes_inset is not None:
                hole = holes_inset(poly)
                for h in polys(hole):
                    if h.area > 3e-4: holes.append([list(map(float, xy)) for xy in np.array(h.exterior.coords)[:-1]])
            out.append(dict(piece=piece, joint=joint, origin=list(map(float, p)), u=list(map(float, u)), v=list(map(float, v)), n=list(map(float, n)),
                            outline=[list(map(float, xy)) for xy in np.array(poly.exterior.coords)[:-1]], holes=holes,
                            bones=[list(map(float, b)) for b in bones], ring=ring))
        return out
    section = section or sdf_section
    caps = []
    nk = J['neck']
    # middle line: torso and head halves; the torso is hollow (organs sit in the cavity), the head has a skull cavity
    for side, sx in (('L', -1), ('R', 1)):
        n = np.array([-sx, 0.0, 0.0])          # each half's cut faces the other half
        u, v, n = basis(n, (0, 0, 1))
        p = np.array(mid_p, float)   # centre of the sampling square (the plane itself is x = 0)
        S = section(p, u, v)
        below = halfplane(p, u, v, nk['p'], nk['n'])
        above = halfplane(p, u, v, nk['p'], -nk['n'])
        hc = np.asarray(brain_center if brain_center is not None else ape.brain['center'], float)
        cu, cv = (hc - p) @ u, (hc - p) @ v
        skull = Point(cu, cv).buffer(0.125)   # the game refits this opening round the brain
        caps += emit(f'torso_{side}', 'mid', p, u, v, n, S.intersection(below),
                     holes_inset=lambda poly: poly.buffer(-cavity_inset).intersection(halfplane(p, u, v, nk['p'] - nk['n'] * 0.02, nk['n'])))
        caps += emit(f'head_{side}', 'mid', p, u, v, n, S.intersection(above),
                     holes_inset=lambda poly: poly.buffer(-0.018).intersection(skull), ring=True)
    # neck: head halves face down, torso halves face up
    for side, sx in (('L', -1), ('R', 1)):
        for piece, nn in ((f'head_{side}', -nk['n']), (f'torso_{side}', nk['n'])):
            u, v, n = basis(nn, (0, 1, 0))
            p = nk['p']
            S = section(p, u, v, half=0.25).intersection(Point(0, 0).buffer(nk['r']))
            S = S.intersection(halfplane(p, u, v, np.zeros(3), np.array([-sx, 0, 0.0])))   # keep this side (x * sx > 0)
            spine = (np.array([0, -0.035, 0]) @ u, np.array([0, -0.035, 0]) @ v)
            if centroid_bones and not S.is_empty:   # 3.5 cm behind the middle of the neck (the half's straight edge)
                full = section(p, u, v, half=0.25).intersection(Point(0, 0).buffer(nk['r']))
                c = full.centroid if not full.is_empty else Point(0, 0)
                spine = (c.x + spine[0], c.y + spine[1])
            caps += emit(piece, 'neck', p, u, v, n, S, bones=[(spine[0], spine[1], 0.022, 0.02)])
    # arm joints: the distal piece's cap faces back toward the body, the proximal piece's faces out
    chain = {'shoulder': ('torso', 'upperarm'), 'elbow': ('upperarm', 'forearm'), 'wrist': ('forearm', 'hand')}
    for side in ('L', 'R'):
        for jn, (prox, dist) in chain.items():
            j = J[f'{jn}_{side}']
            for piece, nn in ((f'{prox}_{side}', j['n']), (f'{dist}_{side}', -j['n'])):
                u, v, n = basis(nn, (0, 1, 0))
                S = section(j['p'], u, v, half=0.2).intersection(Point(0, 0).buffer(j['r']))
                best = max(polys(S), key=lambda g: -g.distance(Point(0, 0))) if polys(S) else S
                r = np.sqrt(best.area / np.pi) if not best.is_empty else 0.03
                c = best.centroid if centroid_bones and not best.is_empty else Point(0, 0)
                caps += emit(piece, jn, j['p'], u, v, n, best, bones=[(c.x, c.y, r * 0.34, r * 0.3)])
    return caps

def chain_edges(bm, es):
    """Order boundary edges into polylines (closed loops come back to their start)."""
    bm.verts.ensure_lookup_table()
    adj = {}
    for a, b in es:
        adj.setdefault(a, []).append(b); adj.setdefault(b, []).append(a)
    seen = set(); chains = []
    ends = [v for v, n in adj.items() if len(n) == 1]
    for start in ends + list(adj):
        if start in seen:
            continue
        chain = [start]; seen.add(start); cur = start
        while True:
            nxt = [n for n in adj[cur] if n not in seen]
            if not nxt:
                break
            cur = nxt[0]; chain.append(cur); seen.add(cur)
        if len(chain) > 2:
            chains.append(chain)
    return chains

EYE_COLS = {'Sclera': (0.95, 0.94, 0.9), 'Iris': (0.5, 0.27, 0.07), 'Pupil': (0.012, 0.01, 0.01), 'Shine': (1, 1, 1)}

def add_eyes(ape, parent_for):
    """Big cartoon eyeballs: one sphere each with its pole looking forward, so the iris and pupil edges
    follow its rings exactly, plus two catch lights. parent_for(side) gives the piece."""
    from ape_sdf import EYE_R
    out = []
    rings = 20
    for s in (-1, 1):
        side = 'L' if s < 0 else 'R'
        c = Vector(ape.points[f'eye{s}'])
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=rings, radius=EYE_R)
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=__import__('mathutils').Matrix.Rotation(-math.pi / 2, 3, 'X'))
        me = bpy.data.meshes.new(f'SM_ApeEye_{side}')
        bm.to_mesh(me); bm.free()
        for nm in ('Sclera', 'Iris', 'Pupil'):
            me.materials.append(material(f'MAT_Eye_{nm}', EYE_COLS[nm], 0.2))
        step = 180 / rings
        for p in me.polygons:
            p.use_smooth = True
            d = p.center.normalized()
            ang = math.degrees(math.acos(max(-1, min(1, d.y))))
            p.material_index = 2 if ang < 4 * step else 1 if ang < 7 * step else 0   # big iris and pupil
        o = link(bpy.data.objects.new(me.name, me))
        o.location = c
        o.parent = parent_for(side)
        out.append(o)
        for i, (dirn, r) in enumerate([((s * 0.34, 0.86, 0.22), 0.0095), ((-s * 0.22, 0.92, -0.26), 0.0045)]):
            bm = bmesh.new()
            bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=r)
            sm = bpy.data.meshes.new(f'SM_ApeEye_Shine{i}_{side}')
            bm.to_mesh(sm); bm.free()
            for p in sm.polygons: p.use_smooth = True
            sm.materials.append(material('MAT_Eye_Shine', EYE_COLS['Shine'], 0.2))
            so = link(bpy.data.objects.new(sm.name, sm))
            dv = Vector(dirn).normalized()
            so.location = c + dv * (EYE_R + 0.0005)
            so.scale = (1, 0.45, 1)
            so.rotation_mode = 'QUATERNION'
            so.rotation_quaternion = Vector((0, 1, 0)).rotation_difference(dv)
            so.parent = parent_for(side)
            out.append(so)
    return out

def export_glb(objs, path, texcoords=False):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True,
                              export_apply=True, export_normals=True, export_materials='EXPORT',
                              export_texcoords=texcoords, export_extras=True, export_vertex_color='ACTIVE',
                              export_all_vertex_colors=False)

def y_up(v):
    """Blender (x, y, z) -> glTF/three.js (x, z, -y)."""
    return [v[0], v[2], -v[1]]

def convert_meta(meta):
    def conv(o):
        if isinstance(o, dict):
            return {k: conv(v) for k, v in o.items()}
        if isinstance(o, list) and len(o) == 3 and all(isinstance(x, (int, float)) for x in o):
            return y_up(o)
        if isinstance(o, list):
            return [conv(x) for x in o]
        return o
    out = conv(meta)
    for j in out['joints'].values():   # normals turn the same way as points
        pass
    return out

if __name__ == '__main__':
    os.makedirs(OUT_DIR, exist_ok=True)
    reset()
    objs, meta, ape = build_dummy()
    eyes = add_eyes(ape, lambda side: objs[f'head_{side}'])
    if not os.environ.get('NO_AO'):
        import bake_ao
        bake_ao.bake(list(objs.values()))
    export_glb(list(objs.values()) + eyes, os.path.join(OUT_DIR, 'ape-dummy.glb'))
    with open(os.path.join(OUT_DIR, 'ape-dummy.json'), 'w') as f:
        json.dump(convert_meta(meta), f, separators=(',', ':'))
    log('pieces', {k: v['tris'] for k, v in meta['pieces'].items()})
    log('caps', {k: [(c['joint'], len(c['outline']), len(c['holes'])) for c in v['caps']] for k, v in meta['pieces'].items()})

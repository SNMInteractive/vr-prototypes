"""The player ape since Dec 30: "Player for your gorilla tag fangame" by rpgt (CC BY 4.0, see
assets/LICENSE-player.md), fitted to the game. The shape is the model's own. Added here: the game's rig,
a simple flat face (the model's own face picture was not in the file) and the tone map that goes with it.
Only the model's three meshes and its bones are read; nothing else in the file is used.
  python -I build_player_rpgt.py <the .blend> <03-ape-gore-playground/assets>      (bpy 5.x)
Writes ape-player.glb, ape-player.json and ape-player-tone.png."""
import sys, json, math, bpy, bmesh, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
SRC, OUT = sys.argv[1:3]
S = 0.2                    # game metres per model unit
HANDS = 1.3                # the hands are drawn this much bigger (the game then fits them to the controller: look/hands.js)
DOWN = math.radians(29.2)  # the arms rest this far below level
GRIP = 0.14                # m from the wrist to the middle of the palm
DRAWN = 0.85               # APE_SCALE in index.html
TONE = 1024

bpy.ops.wm.open_mainfile(filepath=SRC, load_ui=False, use_scripts=False)
arm = bpy.data.objects['Object_4']
for pb in arm.pose.bones:            # the model's own rest pose, only stood upright (Bone_01)
    if pb.name != 'Bone_01': pb.matrix_basis.identity()
dg = bpy.context.evaluated_depsgraph_get()
bone_at = {pb.name: np.array(arm.matrix_world @ pb.head) for pb in arm.pose.bones}

def read(name):
    o = bpy.data.objects[name]; e = o.evaluated_get(dg); me = e.to_mesh()
    P = np.array([o.matrix_world @ v.co for v in me.vertices])
    W = [{o.vertex_groups[g.group].name: g.weight for g in v.groups} for v in o.data.vertices]
    F = [list(p.vertices) for p in me.polygons]
    e.to_mesh_clear()
    return P, W, F

# every loose piece of the three meshes: (kind, points, faces, weights)
pieces = []
for name, kind0 in (('Object_7', None), ('Object_8', 'face'), ('Object_9', 'patch')):
    P, W, F = read(name)
    key = {}; rep = np.array([key.setdefault(tuple(np.round(p, 4)), len(key)) for p in P])   # welded by place
    first = np.zeros(len(key), int); first[rep[::-1]] = np.arange(len(P))[::-1]
    P2 = P[first]; W2 = [W[i] for i in first]
    F2 = [f2 for f in F for f2 in [[int(rep[i]) for i in f]] if len(set(f2)) == len(f2)]
    root = list(range(len(P2)))
    def find(i):
        while root[i] != i: root[i] = root[root[i]]; i = root[i]
        return i
    for f in F2:
        for i in f[1:]: root[find(i)] = find(f[0])
    comps = {}
    for f in F2: comps.setdefault(find(f[0]), []).append(f)
    for faces in comps.values():
        ids = sorted({i for f in faces for i in f}); m = {v: k for k, v in enumerate(ids)}
        tot = {}
        for i in ids:
            for g, w in W2[i].items(): tot[g] = tot.get(g, 0) + w
        pieces.append(dict(kind=kind0, top=max(tot, key=tot.get), P=P2[ids], W=[W2[i] for i in ids],
                           F=[[m[i] for i in f] for f in faces]))

ZMIN = min(p['P'][:, 2].min() for p in pieces)
def to_game(P):   # Blender coords of the game's copy: facing +y (glTF -z), floor at 0, metres
    P = np.asarray(P, float)
    return np.stack([-P[..., 0] * S, -P[..., 1] * S, (P[..., 2] - ZMIN) * S], -1)

R_UP = {'005.L', '006.R'}; R_FORE = {'008.L', '007.R'}
HAND_B = {'010.L', '009.R'}
FINGER = {}   # the model's finger bones -> the game's (the first of each chain is inside the palm)
for side, chains in (('L', (('big', 11), ('index', 16), ('thumb', 21))), ('R', (('big', 25), ('index', 30), ('thumb', 35)))):
    for f, n0 in chains:
        n = 5 if f != 'thumb' else 4
        for k in range(n):
            FINGER[n0 + k] = f'hand_{side}' if k == 0 else f'{f}{min(k - 1, 2)}_{side}'
def num(bone): return bone.split('.')[1].split('.')[0]

for p in pieces:
    t = p['top']
    n = int(t.split('.')[1]) if '.' in t else 0
    if p['kind'] == 'face' or t.startswith('Bone.002_'): p['part'] = 'head'
    elif t in ('Bone_01', 'Bone.001_02') : p['part'] = 'torso'
    elif any(t.startswith('Bone.' + a) for a in R_UP): p['part'] = 'upper'
    elif any(t.startswith('Bone.' + a) for a in R_FORE): p['part'] = 'fore'
    else: p['part'] = 'hand'
    p['P'] = to_game(p['P'])
    p['side'] = 'L' if p['P'][:, 0].mean() < 0 else 'R'
assert sum(p['part'] == 'upper' for p in pieces) == 2 and sum(p['part'] == 'hand' for p in pieces) == 2, [(p['part'], p['top']) for p in pieces]

def bpos(prefix):
    return to_game(next(v for k, v in bone_at.items() if k.startswith(prefix + '_')))
shoulder = {s: bpos('Bone.005.L' if s == 'L' else 'Bone.006.R') for s in 'LR'}
elbow = {s: bpos('Bone.008.L' if s == 'L' else 'Bone.007.R') for s in 'LR'}
wrist = {s: bpos('Bone.010.L' if s == 'L' else 'Bone.009.R') for s in 'LR'}
assert shoulder['L'][0] < 0 < shoulder['R'][0]

# the plates (face, belly, ears) lie a hair off the holes they fill: their edges go onto the holes' edges
def rim(p):
    n = {}
    for f in p['F']:
        for a, b in zip(f, f[1:] + f[:1]): n[(min(a, b), max(a, b))] = n.get((min(a, b), max(a, b)), 0) + 1
    return sorted({i for e, k in n.items() if k == 1 for i in e})
fur_rim = np.concatenate([p['P'][rim(p)] for p in pieces if not p['kind'] and rim(p)])
for p in pieces:
    if p['kind']:
        for i in rim(p):
            d = np.linalg.norm(fur_rim - p['P'][i], axis=1)
            assert d.min() < 0.03, d.min()
            p['P'][i] = fur_rim[d.argmin()]

def slim(P, a, b):   # the arms keep the body's proportions: head and body are drawn at DRAWN of their size, the arms' length isn't
    ax = (b - a) / np.linalg.norm(b - a); q = P - a; t = (q @ ax)[:, None] * ax
    return a + t + (q - t) * DRAWN

def lower(P, s):   # the arm from T-pose to hanging DOWN, about the shoulder
    sx = -1 if s == 'L' else 1
    d = np.asarray(P, float) - shoulder[s]
    c, sn = math.cos(DOWN), math.sin(DOWN)
    x, z = d[..., 0] * sx, d[..., 2].copy()
    out = d.copy()
    out[..., 0] = (x * c + z * sn) * sx; out[..., 2] = z * c - x * sn
    return out + shoulder[s]

finger_at = {}
for side, chains in (('L', (('big', 12), ('index', 17), ('thumb', 22))), ('R', (('big', 26), ('index', 31), ('thumb', 36)))):
    for f, n0 in chains:
        for k in range(3):
            q = to_game(next(v for b, v in bone_at.items() if b.startswith('Bone.%03d.%s_' % (n0 + k, side))))
            finger_at[f'{f}{k}_{side}'] = lower(wrist[side] + (q - wrist[side]) * HANDS, side)

def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

BELLY = float(np.round(0.45 * max(p['P'][:, 2].max() for p in pieces if p['part'] == 'torso'), 3))
for p in pieces:
    s, P = p['side'], p['P']
    if p['part'] == 'torso':
        k = ss(BELLY + 0.08, BELLY - 0.02, P[:, 2])
        p['g'] = [{'chest': 1 - k[i], 'belly': k[i]} for i in range(len(P))]
    elif p['part'] == 'head': p['g'] = [{} for _ in P]
    elif p['part'] == 'upper':
        p['g'] = [{f'upperarm_{s}': 1.0} for _ in P]; p['P'] = lower(slim(P, shoulder[s], elbow[s]), s)
    elif p['part'] == 'fore':
        L = np.linalg.norm(wrist[s] - elbow[s])
        along = np.clip(np.linalg.norm(P - elbow[s], axis=1) / L, 0, 1)
        k = ss(0.3, 0.85, along)
        p['g'] = [{f'forearm_{s}': 1 - k[i], f'ftwist_{s}': k[i]} for i in range(len(P))]; p['P'] = lower(slim(P, elbow[s], wrist[s]), s)
    else:
        g = []
        for w in p['W']:
            o = {}
            for b, v in w.items():
                m = int(b.split('.')[1])
                to = FINGER.get(m, f'hand_{s}')
                o[to] = o.get(to, 0) + v
            tot = sum(o.values()) or 1
            g.append({a: v / tot for a, v in o.items()} or {f'hand_{s}': 1.0})
        p['g'] = g; p['P'] = lower(wrist[s] + (P - wrist[s]) * HANDS, s)

BONES = ['chest', 'belly'] + [f'{n}_{s}' for s in 'LR' for n in ('upperarm', 'forearm', 'ftwist', 'hand')] + list(finger_at)

# ---- the game's objects
sc = bpy.data.scenes.new('game'); bpy.context.window.scene = sc
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
for coll in (bpy.data.meshes, bpy.data.armatures, bpy.data.materials):
    for d in list(coll):
        if not d.users: coll.remove(d)
def mat(name, col=(0.8, 0.8, 0.8), rough=0.9, emit=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough
    if emit: b.inputs['Emission Color'].default_value = (*col, 1); b.inputs['Emission Strength'].default_value = emit
    return m
BODY = mat('MAT_Ape_Body')

def build(name, parts, cuts, skin=True, alpha=0.0):
    """one object from loose pieces; a point of each keeps its bone weights and whether it is a light patch"""
    V, F, G, KIND = [], [], [], []
    for p in parts:
        n = len(V); V += list(p['P']); G += p['g']; F += [[i + n for i in f] for f in p['F']]
        KIND += [p['kind'] or 'fur'] * len(p['F'])
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in V], [], F); me.update()
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob)
    names = [b for b in BONES if any(b in g for g in G)]
    for b in names: ob.vertex_groups.new(name=b)
    for i, g in enumerate(G):
        for b, w in g.items():
            if w > 1e-4: ob.vertex_groups[b].add([i], float(w), 'REPLACE')
    for k in ('fur', 'face', 'patch'):
        me.materials.append(mat(f'{name}_{k}'))
    for poly, k in zip(me.polygons, KIND): poly.material_index = ('fur', 'face', 'patch').index(k)
    bm = bmesh.new(); bm.from_mesh(me)
    if cuts: bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=cuts, use_grid_fill=True)
    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    bm.to_mesh(me); bm.free()
    for poly in me.polygons: poly.use_smooth = True
    col = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    col.data.foreach_set('color', np.tile([1.0, 0.0, 0.0, alpha], len(me.vertices)).astype(np.float32))
    return ob

head = build('SM_ApePlayer_head', [p for p in pieces if p['part'] == 'head'], 2, skin=False)
body = build('SM_ApePlayer_body', [p for p in pieces if p['part'] in ('torso', 'upper', 'fore')], 1)
hands = {s: build(f'SM_ApePlayer_hand_{s}', [p for p in pieces if p['part'] == 'hand' and p['side'] == s], 1, alpha=1.0) for s in 'LR'}

# ---- the face: eyes, nose holes and a mouth on the flat plate. (x, z) in the model's units above its floor
def at(x, z): return (x * S, (z - ZMIN) * S)
face_bvh = None
def front(x, z):   # how far forward the head's surface is there
    hit = face_bvh.ray_cast(Vector((x, 1.0, z)), Vector((0, -1, 0)))
    assert hit[0] is not None, (x, z)
    return hit[0].y
face_bvh = BVHTree.FromPolygons([v.co.copy() for v in head.data.vertices], [p.vertices[:] for p in head.data.polygons])
EYE_X, EYE_Z = at(0.29, 1.50)
MOUTH_X, MOUTH_Z = at(0.30, 1.04)
NOSE_X, NOSE_Z = at(0.075, 1.27)
mouth_top = lambda x: MOUTH_Z + 0.008 + 0.012 * (x / MOUTH_X) ** 2   # a smile
def mouth_sd(x, z):   # < 0 inside: a thick smiling line with round ends
    xc = np.clip(x, -MOUTH_X, MOUTH_X)
    mid = MOUTH_Z - 0.004 + 0.016 * (xc / MOUTH_X) ** 2
    return np.hypot(x - xc, z - mid) - 0.0085
def nose_sd(x, z):
    return (np.hypot((np.abs(x) - NOSE_X) / 0.0075, (z - NOSE_Z) / 0.0105) - 1) * 0.0085

# the jaw in the skin: how much of the drop each point takes. All by place, so the plate and the head stay closed
V = np.array([v.co for v in head.data.vertices])
x, y, z = V[:, 0], V[:, 1], V[:, 2]
jaw = ss(MOUTH_Z + 0.016, MOUTH_Z - 0.022, z) * ss(0.19, 0.10, np.abs(x)) * ss(0.02, 0.11, y)
a = head.data.attributes.new('_JAW', 'FLOAT', 'POINT'); a.data.foreach_set('value', jaw.astype(np.float32))

# ---- one UV sheet for head and body (the tone map, and where blood lands)
for o in sc.collection.objects: o.select_set(o in (head, body))
bpy.context.view_layer.objects.active = head
for o in (head, body): o.data.uv_layers.new(name='UVMap')
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.006, area_weight=0.0)
bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=0.006, rotate=True)
bpy.ops.object.mode_set(mode='OBJECT')

tone = np.zeros((TONE, TONE, 4), np.float32); tone[..., 3] = 1
done = np.zeros((TONE, TONE), bool)
for ob in (head, body):
    me = ob.data; uv = me.uv_layers[0].data
    for poly in me.polygons:
        light = poly.material_index > 0
        q = np.array([uv[i].uv[:] for i in poly.loop_indices]) * TONE - 0.5
        P = np.array([me.vertices[i].co[:] for i in poly.vertices])
        lo = np.maximum(np.floor(q.min(0)).astype(int) - 1, 0); hi = np.minimum(np.ceil(q.max(0)).astype(int) + 1, TONE - 1)
        gx, gy = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
        d = (q[1, 1] - q[2, 1]) * (q[0, 0] - q[2, 0]) + (q[2, 0] - q[1, 0]) * (q[0, 1] - q[2, 1])
        if abs(d) < 1e-9: continue
        a0 = ((q[1, 1] - q[2, 1]) * (gx - q[2, 0]) + (q[2, 0] - q[1, 0]) * (gy - q[2, 1])) / d
        a1 = ((q[2, 1] - q[0, 1]) * (gx - q[2, 0]) + (q[0, 0] - q[2, 0]) * (gy - q[2, 1])) / d
        a2 = 1 - a0 - a1
        e = 1.2 / max(1.0, math.sqrt(abs(d)))   # (a little past the edge, so no seam shows)
        inside = (a0 >= -e) & (a1 >= -e) & (a2 >= -e)
        if not inside.any(): continue
        px, py = gx[inside], gy[inside]
        pos = a0[inside, None] * P[0] + a1[inside, None] * P[1] + a2[inside, None] * P[2]
        core = (a0[inside] >= 0) & (a1[inside] >= 0) & (a2[inside] >= 0)
        keep = core | ~done[py, px]
        px, py, pos, core = px[keep], py[keep], pos[keep], core[keep]
        tone[py, px, 0] = 1.0 if light else 0.0
        if light and ob is head:
            sd = np.minimum(mouth_sd(pos[:, 0], pos[:, 2]), nose_sd(pos[:, 0], pos[:, 2]))
            sd = np.where(pos[:, 1] > 0.08, sd, 1.0)
            tone[py, px, 1] = np.clip(0.5 - sd / 0.006, 0, 1)
        done[py, px] |= core
img = bpy.data.images.new('tone', TONE, TONE, alpha=True)
img.pixels.foreach_set(tone.ravel()); img.filepath_raw = OUT + '/ape-player-tone.png'; img.file_format = 'PNG'; img.save()
for ob in (head, body):
    ob.data.materials.clear(); ob.data.materials.append(BODY)
    for poly in ob.data.polygons: poly.material_index = 0
for ob in hands.values():
    ob.data.materials.clear(); ob.data.materials.append(BODY)
    for poly in ob.data.polygons: poly.material_index = 0

# ---- the eyes: two flat black ovals with a catch light (they grow when you talk)
black, white = mat('MAT_Eye_Pupil', (0.008, 0.008, 0.01), 0.25), mat('MAT_Eye_Shine', (1, 1, 1), 0.5, emit=0.8)
def oval(name, r, centre, parent, m):
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1)
    for v in bm.verts: v.co = Vector((v.co.x * r[0], v.co.y * r[1], v.co.z * r[2]))
    bm.to_mesh(me); bm.free(); me.materials.append(m)
    for p in me.polygons: p.use_smooth = True
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob)
    ob.parent = parent; ob.location = centre
    return ob
eye_y = front(EYE_X, EYE_Z)
for s, sx in (('L', -1), ('R', 1)):
    c = Vector((sx * EYE_X, front(sx * EYE_X, EYE_Z) - 0.001, EYE_Z))
    oval(f'SM_ApeEye_{s}', (0.019, 0.007, 0.027), c, head, black)
    oval(f'SM_ApeEye_Shine0_{s}', (0.0055, 0.003, 0.0065), c + Vector((0.006, 0.0062, 0.010)), head, white)
mouth = bpy.data.objects.new('SM_ApePlayer_mouth', None); sc.collection.objects.link(mouth)
mouth.location = (0, front(0, MOUTH_Z), MOUTH_Z)

# ---- the rig: the game's bone names, where this model's joints are
rig = bpy.data.objects.new('RIG_ApePlayer', bpy.data.armatures.new('RIG_ApePlayer')); sc.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
def bone(name, h, t, parent=None):
    b = rig.data.edit_bones.new(name); b.head = Vector(h); b.tail = Vector(t)
    if parent: b.parent = rig.data.edit_bones[parent]
bone('chest', (0, 0, BELLY), (0, 0, BELLY + 0.12)); bone('belly', (0, 0, BELLY), (0, 0, BELLY - 0.1), 'chest')
grips = {}
for s, sx in (('L', -1), ('R', 1)):
    e, w = lower(elbow[s], s), lower(wrist[s], s)
    out = w - e; out /= np.linalg.norm(out)
    bone(f'upperarm_{s}', shoulder[s], e, 'chest')
    bone(f'forearm_{s}', e, w, f'upperarm_{s}'); bone(f'ftwist_{s}', e, w, f'upperarm_{s}')
    bone(f'hand_{s}', w, w + out * 0.06)
    for f in ('index', 'big', 'thumb'):
        for k in range(3):
            h = finger_at[f'{f}{k}_{s}']
            t = finger_at[f'{f}{k + 1}_{s}'] if k < 2 else h + (h - finger_at[f'{f}1_{s}'])
            bone(f'{f}{k}_{s}', h, t, f'{f}{k - 1}_{s}' if k else f'hand_{s}')
    grips[s] = (w + out * GRIP, -out)
bpy.ops.object.mode_set(mode='OBJECT')
for ob in (body, *hands.values()):
    ob.parent = rig
    ob.modifiers.new('rig', 'ARMATURE').object = rig

# ---- the numbers the game reads (glTF coords: y up, facing -z)
gl = lambda p: [float(p[0]), float(p[2]), float(-p[1])]
eyes = [0.0, float(EYE_Z), float(-eye_y)]
def radius(s, p, d, verts):   # how thick the forearm is at p, towards d
    q = verts - p
    up = grips[s][1]
    slab = q[np.abs(q @ up) < 0.03]
    return float((slab @ d).max())
BV = np.array([v.co for v in body.data.vertices])
G = {}
for s in 'LR':
    o, up = grips[s]
    y_ = np.array(gl(up)); z_ = np.array([0.0, 0.0, 1.0]); x_ = np.cross(y_, z_); x_ /= np.linalg.norm(x_)
    G[s] = dict(origin=gl(o), x=x_.tolist(), y=y_.tolist(), z=np.cross(x_, y_).tolist())
o, up = grips['R']
xr = np.array(G['R']['x']); xr_b = np.array([xr[0], -xr[2], xr[1]])
thick = radius('R', o + up * 0.17, xr_b, BV)
thick2 = radius('R', o + up * 0.2, -xr_b, BV)
head_v = np.array([v.co for v in head.data.vertices])
low = float(head_v[:, 2].min()) - EYE_Z
meta = dict(eyes=eyes, eye=dict(x=float(EYE_X), r=0.027), jaw_hinge=[0.0, float(MOUTH_Z), 0.0],
            arm_upper=float(np.linalg.norm(elbow['L'] - shoulder['L'])), arm_lower=float(np.linalg.norm(wrist['L'] - elbow['L'])),
            grips=G, shoulders={s: [e + DRAWN * (a - e) for a, e in zip(gl(shoulder[s]), eyes)] for s in 'LR'},
            watch=dict(y=0.17, surface_x=thick, axis_x=0.0), hud=dict(y=0.2, surface_x=-thick2),
            head=dict(flat=True, slitY=float(MOUTH_Z - EYE_Z), neckSkin=[low - 0.06, low - 0.03], neckFlatY=None,
                      neckPivot=[DRAWN * (a - e) for a, e in zip(gl(bpos('Bone.002')), eyes)]),
            wrist='welded', belly_len=BELLY, body_fwd=0.0, source='rpgt, CC BY 4.0, fitted for this game')
json.dump(meta, open(OUT + '/ape-player.json', 'w'), indent=1, default=float)

bpy.ops.export_scene.gltf(filepath=OUT + '/ape-player.glb', export_format='GLB', use_active_scene=True, export_yup=True,
                          export_attributes=True, export_vertex_color='NAME', export_vertex_color_name='Color', export_all_vertex_colors=False,
                          export_normals=True, export_animations=False, export_materials='EXPORT', export_apply=False)
for o in sc.collection.objects:
    if o.type == 'MESH': print(o.name, len(o.data.vertices))
print(json.dumps({k: meta[k] for k in ('eyes', 'arm_upper', 'arm_lower', 'shoulders', 'watch', 'hud', 'head', 'belly_len')}, default=float))

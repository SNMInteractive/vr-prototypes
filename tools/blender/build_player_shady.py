"""Build the player's ape from Shady's own player model (he made it with Tripo) with headless Blender.

    python3 -I tools/blender/build_player_shady.py "<Shady's player>.glb"

Writes 03-ape-gore-playground/assets/ape-player.glb + .json in the same layout as build_player.py, so the
game rigs it the same way. His model (torso, long arms, big round head, light face mask and chest) is:
  - turned to face +y, scaled 1.5x (then it is our ape's size: same arm lengths, eyes and muzzle within a
    centimetre or two) and its arms turned out to our rest pose (60 degrees from vertical) with its own
    skeleton, which is then dropped;
  - cut into body (torso and arms) and head, cleanly at the neck; his hands are cut off at the wrist and our
    three-finger hands go on instead (they curl with the triggers and carry the watch);
  - given a mouth that opens in the head's own skin (Shady: the head must not split in two when you talk):
    a slit along the back of his smile, a dark pocket inside (roof, floor, back wall) joined to the lips, a
    jaw weight on every vertex ('_jaw', the game drops it down and forward so the lower face stretches as
    one piece), a row of top teeth, and a path for the game's tongue (see cut_mouth);
  - coloured in his design (STYLE=his, the default since Dec 12): his light face mask, ears and chest plate and
    his dark pupils, nostrils and smile line come from his colour map as a tone map in his UVs
    (assets/ape-tone.png; vertex alpha 0 marks his skin), so the game draws his painted edges crisply with
    the coat colour of your choice; the inside of the mouth is mouth colour by vertex; black eyeballs with a
    light rim where his eyes are; no tuft. STYLE=ours gives the earlier restyle: patches as vertex signed
    distances (blue coat, tan skin), our big amber eyes and our three-spike tuft.
The head's measurements the game needs (mouth slit height, neck blend, cheek edge) go in the .json.
"""
import bpy, bmesh, sys, os, re, json, math, copy
import numpy as np
from mathutils import Vector, Matrix
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, '..', '..', '.claude', 'skills', 'blender-character-rigging', 'scripts'))
import build_ape as BA
import build_player as BP
import ape_sdf
from ape_sdf import Ape

SRC = sys.argv[1]
OUT = os.environ.get('OUT', os.path.join(BA.OUT_DIR, 'ape-player'))
K, TZ = 1.5, -0.405          # his model x1.5, torso bottom on z = 0
SLIT_Z, SLIT_CURVE = 0.5935, 5.0  # the mouth slit: along the back of his smile (a slot 6 mm tall, 4 cm deep), z = SLIT_Z + SLIT_CURVE x^2
CORNER = 0.06                # the mouth's corners (his smile's ends, at 5.5 cm), |x|
JAW_W = 0.095                # half width of the jaw
BAG_D, BAG_K = 0.05, 6       # the mouth's inside: how deep (back from the slit) and in how many rings
ROOF_H, FLOOR_H = 0.022, 0.012   # how far the roof rises above the slit and the floor dips below it
FLOOR_FADE = 0.75            # the floor's back drops this much less than the bottom lip (it stays clear of the body's top)
NECK_Z = 0.535               # head / body cut, just under his chin
EYE_R = 0.036                # our eyeballs, at his eyes
HAND_S = 1.35                # our hands, bigger to suit his thick arms (scaled about the wrist)
# Shady (Dec 14, "fix the wrists"): no furry cuff ring; the forearm narrows into a slim wrist that widens into the hand
ape_sdf.WRIST_TAPER = (0.05, 0.024, 0.105, 0.024)   # only a thin neck from the palm, hidden inside the forearm's end
WRIST_SLIM_R = 0.034         # his forearm narrows to this at its end, just inside the back of our hand
WRIST_CUT = 0.022            # his arm ends 2.2 cm past his wrist joint, inside the back of our hand
WRIST_IN = 0.003             # ... at least this deep under the hand's skin
WRIST_IN_FROM = -0.004       # from this far up the arm from the joint (above it the arm is the outside)

def log(*a): print('[shady]', *a, flush=True)

# STYLE 'his' (default since Dec 12, Shady: "change the current player to this design"): his own painted
# design: the face mask, ears and chest plate, the black eyes, nostrils and smile line come from his colour
# map, kept as a UV tone map (assets/ape-tone.png) so the patch edges are as crisp as his painting; no tuft;
# our eyeballs black with a light rim like his. STYLE 'ours': the earlier restyle (vertex patches, amber
# eyes, tuft).
STYLE = os.environ.get('STYLE', 'his')
HIS = STYLE == 'his'
TONE_PNG = os.path.join(BA.OUT_DIR, 'ape-tone.png')
TONE_RES = 1024
FUR_UV = None   # set by tone_map: a UV well inside his plain fur (for faces added to his skin: caps)
DARK_UV = None  # a UV inside his dark smile line (for the inside of the mouth)

# ---------------------------------------------------------------- his model, posed and placed
def load_his(pose=None, keep_groups=False):
    """pose: None for the player's rest pose (each arm straight, 60 degrees out from vertical), or
    {s: (upper arm direction, forearm direction)} in our frame (s = -1 our left, +1 our right).
    keep_groups: keep his skin weights (vertex groups named after his bones)."""
    bpy.ops.import_scene.gltf(filepath=SRC)
    for o in list(bpy.data.objects):
        if o.type == 'MESH' and len(o.data.vertices) < 100: bpy.data.objects.remove(o)
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    body = next(o for o in bpy.data.objects if o.type == 'MESH')
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='POSE')
    def aim(name, child, tgt):   # turn a bone about its head so its child's head lies along tgt
        pb = arm.pose.bones[name]
        head = pb.head.copy()
        cur = (arm.pose.bones[child].head - head).normalized()
        R = Matrix.Translation(head) @ cur.rotation_difference(tgt).to_matrix().to_4x4() @ Matrix.Translation(-head)
        pb.matrix = R @ pb.matrix
        bpy.context.view_layer.update()
    for side, s in (('L', 1), ('R', -1)):   # his own frame: faces -y, his left at +x
        if pose is not None:
            his = lambda d: Vector((-d[0], -d[1], d[2])).normalized()   # ours -> his (turned 180 degrees about z)
            du, df = pose[-s]
            aim(f'{side}_Upperarm', f'{side}_Forearm', his(du))
            aim(f'{side}_Forearm', f'{side}_Hand', his(df))
            continue
        pb = arm.pose.bones[f'{side}_Upperarm']
        head = pb.bone.head_local.copy()
        cur = (arm.data.bones[f'{side}_Hand'].head_local - head).normalized()
        tgt = Vector((s * math.sin(math.radians(60)), 0.0, -math.cos(math.radians(60))))
        R = Matrix.Translation(head) @ cur.rotation_difference(tgt).to_matrix().to_4x4() @ Matrix.Translation(-head)
        pb.matrix = R @ pb.matrix
        bpy.context.view_layer.update()
    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.context.view_layer.update()
    J = {}
    for side in 'LR':
        for n, key in (('Upperarm', 'shoulder'), ('Forearm', 'elbow'), ('Hand', 'wrist')):
            J[f'{key}_{side}'] = arm.matrix_world @ arm.pose.bones[f'{side}_{n}'].head
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.modifier_apply(modifier=next(m for m in body.modifiers if m.type == 'ARMATURE').name)
    body.parent = None
    bpy.data.objects.remove(arm)
    M = Matrix.Translation((0, 0, TZ)) @ Matrix.Scale(K, 4) @ Matrix.Rotation(math.pi, 4, 'Z')
    body.data.transform(M @ body.matrix_world); body.matrix_world = Matrix.Identity(4)
    J = {k: np.array(M @ v) for k, v in J.items()}
    # his left is now at -x, as ours (s = -1)
    joints = {s: dict(shoulder=J[f'shoulder_{side}'], elbow=J[f'elbow_{side}'], wrist=J[f'wrist_{side}'])
              for s, side in ((-1, 'L'), (1, 'R'))}
    # weld the copies glTF made along his texture seams (each seam is otherwise an open edge)
    bm = bmesh.new(); bm.from_mesh(body.data); n0 = len(bm.verts)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.to_mesh(body.data); bm.free()
    log('welded', n0, '->', len(body.data.vertices), 'verts')
    smooth_his(body)
    joints = shape_his(body, joints)
    if not keep_groups: body.vertex_groups.clear()
    body.name = body.data.name = 'SM_Shady'
    return body, joints

SLIM = float(os.environ.get('SLIM', 0.88))     # torso width/depth and arm thickness (Shady, Dec 13: "a little more skinnier")
ARM_SLIM = float(os.environ.get('ARM_SLIM', 0.8))   # arm thickness (Dec 16, Shady: the arms and hands "feel weird": his reference's arms are thinner than its hands)
HAND_FLAT = float(os.environ.get('HAND_FLAT', 0.8))   # our hands' thickness (back of the hand to the palm), flatter like his reference
BODY_S = float(os.environ.get('BODY_S', 0.88))   # the torso's size (Shady, Dec 14: "make the size of the model like the size of the model in the picture")
NECK_DROP = float(os.environ.get('NECK_DROP', 0.05))   # the body sits this much lower under the head (Shady: "the chin is touching the chest")
def vsmooth(t):
    t = np.clip(t, 0.0, 1.0); return t * t * (3 - 2 * t)
ARM_GROUP = re.compile(r'^[LR]_(Upperarm|Forearm|Elbow|Hand|Pinky|Ring|Mid|Index|Thumb)')
def shape_his(ob, joints):
    """Slimmer and a longer neck, keeping his head as modelled: the torso narrows to SLIM about its middle line
    (fading out over the neck, so the cut at NECK_Z still meets the head's ring), each arm thins to SLIM about its
    own bone line and moves in with the shoulder, and everything below the neck drops NECK_DROP (the neck
    stretches). Arm-ness per vertex comes from his own skin weights. Returns the joints, moved the same way."""
    me = ob.data
    P = np.array([v.co[:] for v in me.vertices]); n = len(P)
    W = {-1: np.zeros(n), 1: np.zeros(n)}
    names = {g.index: g.name for g in ob.vertex_groups}
    for v in me.vertices:
        for g in v.groups:
            nm = names[g.group]
            if ARM_GROUP.match(nm): W[-1 if nm[0] == 'L' else 1][v.index] += g.weight   # his left is our -x
    a_all = np.clip(W[-1] + W[1], 0, 1)
    x, y, z = P.T
    core = (np.abs(x) < 0.1) & (z > 0.12) & (z < NECK_Z - 0.06) & (a_all < 0.05)
    cy = float((y[core].min() + y[core].max()) / 2)
    def torso(Q):   # narrower about x = 0, y = cy, and smaller towards the neck; none over the neck
        u = 1 - vsmooth((Q[..., 2] - (NECK_Z - 0.08)) / 0.06)
        f = 1 - (1 - SLIM * BODY_S) * u
        R = Q.copy(); R[..., 0] = Q[..., 0] * f; R[..., 1] = cy + (Q[..., 1] - cy) * f
        R[..., 2] = Q[..., 2] + (NECK_Z - 0.05 - Q[..., 2]) * (1 - BODY_S) * u
        return R
    out = torso(P)
    new_j = {}
    for s in (-1, 1):
        J = joints[s]; sh, el, wr = J['shoulder'], J['elbow'], J['wrist']
        d_sh = torso(sh) - sh
        pts = [sh, el, wr, wr + 0.6 * (wr - el)]
        best = np.full(n, np.inf); C = np.zeros_like(P)
        for A, B in zip(pts[:-1], pts[1:]):
            AB = B - A; t = np.clip(((P - A) @ AB) / (AB @ AB), 0, 1); Cs = A + t[:, None] * AB
            d = np.linalg.norm(P - Cs, axis=1); m = d < best; best[m] = d[m]; C[m] = Cs[m]
        arm = C + (P - C) * ARM_SLIM + d_sh
        a = np.clip(W[s], 0, 1)[:, None]
        out = out * (1 - a) + arm * a
        new_j[s] = {k: v + d_sh for k, v in J.items()}
    drop = NECK_DROP * (1 - vsmooth((out[:, 2] - (NECK_Z - 0.065)) / 0.06))
    out[:, 2] -= drop
    for s in (-1, 1):
        for k in new_j[s]: new_j[s][k] = new_j[s][k] - np.array([0, 0, NECK_DROP])
    me.vertices.foreach_set('co', out.astype(np.float32).ravel()); me.update()
    log('shape: slim', SLIM, 'torso middle y', round(cy, 3), 'shoulders in', round(float(abs(torso(joints[1]['shoulder'])[0] - joints[1]['shoulder'][0])) * 100, 1), 'cm, body down', NECK_DROP)
    return new_j

SMOOTH_IT = int(os.environ.get('SMOOTH_IT', 70))
FACE_IT = int(os.environ.get('FACE_IT', 80))   # Taubin passes over his skin (0: his surface as modelled)
def smooth_his(ob):
    """Shady (Dec 12): "flatten the surface of our player so there is no bumps": his model's clay lumps are
    smoothed out (Taubin smoothing: a shrink step and an inflate step each pass, so it keeps its size). His
    face's features stay as modelled: the smile's slot and lips (the mouth is cut along them), the nostrils
    and the eye discs, fading in over 2 cm round them."""
    if SMOOTH_IT <= 0: return
    me = ob.data
    P = np.array([v.co[:] for v in me.vertices]); n = len(P)
    E = np.array([e.vertices[:] for e in me.edges])
    x, y, z = P.T
    def box(cx, hx, cz, hz, ymin):   # 1 outside, 0 inside a feature, over 2 cm
        d = np.maximum(np.maximum(np.abs(x - cx) - hx, np.abs(z - cz) - hz), ymin - y)
        return np.clip(d / 0.012, 0, 1)
    # (tight round each feature since Dec 13, Shady: "smoothen it out": the rest of his face is smoothed too)
    w = np.minimum.reduce([box(0, 0.068, SLIT_Z + 0.002, 0.016, 0.10),    # the smile and lips
                           box(0, 0.04, 0.645, 0.022, 0.14),              # the nose
                           box(-0.073, 0.03, 0.703, 0.03, 0.09), box(0.073, 0.03, 0.703, 0.03, 0.09)])   # the eyes
    w = w * w * (3 - 2 * w)
    deg = np.bincount(E.ravel(), minlength=n).astype(float)
    open_v = np.zeros(n, bool)   # his small holes' rims stay put (so they still close cleanly)
    bm = bmesh.new(); bm.from_mesh(me)
    for v in bm.verts:
        if v.is_boundary: open_v[v.index] = True
    bm.free()
    w[open_v] = 0
    # his face gets FACE_IT more passes (Shady, Dec 15: "make the face smoother"): his cheeks, brow and muzzle
    face = np.clip((y - 0.06) / 0.04, 0, 1) * np.clip((z - 0.55) / 0.03, 0, 1) * np.clip((0.80 - z) / 0.03, 0, 1)
    Q = P.copy()
    for it in range(SMOOTH_IT + FACE_IT):
        lw = w if it < SMOOTH_IT else w * face
        for lam in (0.5, -0.53):
            acc = np.zeros_like(Q)
            np.add.at(acc, E[:, 0], Q[E[:, 1]]); np.add.at(acc, E[:, 1], Q[E[:, 0]])
            avg = acc / np.maximum(deg, 1)[:, None]
            Q += (lam * lw)[:, None] * (avg - Q)
    me.vertices.foreach_set('co', Q.astype(np.float32).ravel()); me.update()
    dv = np.linalg.norm(Q - P, axis=1)
    log('smoothed his skin:', SMOOTH_IT, 'passes, moved mean', round(float(dv.mean()) * 1000, 2), 'mm, 99%', round(float(np.percentile(dv, 99)) * 1000, 1), 'mm, max', round(float(dv.max()) * 1000, 1), 'mm at', np.round(P[np.argmax(dv)], 3))

def texture_lum(ob):
    """Mean brightness of his colour map at each vertex."""
    me = ob.data
    uv = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    li = np.empty(len(me.loops), np.int64); me.loops.foreach_get('vertex_index', li)
    img = next(i for i in bpy.data.images if 'basecolor' in i.name)
    W, H = img.size; px = np.empty(W * H * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(H, W, 4)
    c = px[np.clip((uv[:, 1] % 1) * H, 0, H - 1).astype(int), np.clip((uv[:, 0] % 1) * W, 0, W - 1).astype(int), :3]
    vc = np.zeros((len(me.vertices), 3)); n = np.zeros(len(me.vertices))
    np.add.at(vc, li, c); np.add.at(n, li, 1)
    return (vc / np.maximum(n, 1)[:, None]).mean(1)

def signed_dist(P, inside):
    """Distance from each vertex to the nearest vertex of the other kind, negative inside."""
    d = np.zeros(len(P))
    if inside.any() and (~inside).any():
        d[inside] = -cKDTree(P[~inside]).query(P[inside])[0]
        d[~inside] = cKDTree(P[inside]).query(P[~inside])[0]
    else:
        d[:] = -1.0 if inside.all() else 1.0
    return d

def tone_his(ob, eye_z):
    """Vertex colour patches from his colour map (see the module notes)."""
    P = np.array([v.co[:] for v in ob.data.vertices])
    lum = texture_lum(ob)
    x, y, z = P.T
    light = lum > 0.42
    face = (y > 0.11) & (z > 0.55) & (z < 0.8) & (np.abs(x) < 0.15)
    eyes = face & ~light & (z > eye_z - 0.04) & (z < eye_z + 0.05) & (np.abs(x) > 0.03) & (np.abs(x) < 0.11)
    mouth = face & ~light & ~eyes & (z > 0.57) & (z < 0.675) & (np.abs(x) < 0.1)
    skin = light | eyes | mouth
    g = np.clip(0.5 - signed_dist(P, skin) / BA.TONE_RANGE[0], 0, 1)
    b = np.clip(0.5 - signed_dist(P, mouth) / BA.TONE_RANGE[1], 0, 1)
    log('tone: skin', int(skin.sum()), 'mouth', int(mouth.sum()), 'of', len(P))
    return g, b

def tone_map(ob):
    """assets/ape-tone.png from his colour map, in his UVs: R = his light patches (face mask, ears, chest
    plate, the eyes' light rims and shines), G = his dark details (pupils, nostrils, smile line), both soft
    0..1 masks with 0.5 on the painted edge (the game draws them crisply with smoothstep). Pixels outside
    his UV islands take the nearest island's value, so filtering never bleeds the black background in."""
    global FUR_UV, DARK_UV
    from PIL import Image, ImageDraw
    from scipy import ndimage
    img = next(i for i in bpy.data.images if 'basecolor' in i.name)
    W, H = img.size; px = np.empty(W * H * 4, np.float32); img.pixels.foreach_get(px)
    px = px.reshape(H, W, 4)[::-1, :, :3]   # Blender's rows run bottom-up; the PNG's (and glTF's v) top-down
    lum = px.mean(2) * 255
    me = ob.data
    uv = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    isl = Image.new('L', (W, H), 0); d = ImageDraw.Draw(isl)
    for p in me.polygons:
        pts = [(float(uv[l, 0] * W), float((1 - uv[l, 1]) * H)) for l in p.loop_indices]
        d.polygon(pts, fill=255, outline=255)
    isl = np.asarray(isl) > 0
    light = isl & (lum > 125)
    def drop_specks(m, n_px):   # flecks of the other colour along his islands' ragged edges
        lab, n = ndimage.label(m)
        if not n: return m
        size = ndimage.sum(m, lab, np.arange(1, n + 1))
        return m & np.concatenate([[False], size >= n_px])[lab]
    light = drop_specks(light, 40)
    light = ~drop_specks(~light & isl, 60) & isl   # (small fur specks inside a patch go too)
    dark = isl & (lum < 32)
    # dark details are the ones on or next to his light patches (not shadowed creases in the fur)
    near_light = ndimage.binary_dilation(light, iterations=14)
    lab, n = ndimage.label(dark)
    keep = np.zeros(n + 1, bool); keep[np.unique(lab[near_light & dark])] = True; keep[0] = False
    dark = drop_specks(keep[lab], 12)
    # thin dark lines drawn inside his light patches (the smile, the nostrils' rims): light all round
    closed = ndimage.binary_closing(light, structure=np.ones((3, 3)), iterations=6)
    dark |= drop_specks(isl & closed & ~light & (lum < 110), 12)
    # inside his nostrils (his map paints them fur-grey): every texel of the nose's faces that isn't light, dark
    P = np.array([v.co[:] for v in me.vertices])
    nd = Image.new('L', (W, H), 0); dn = ImageDraw.Draw(nd)
    for p in me.polygons:
        vs = list(p.vertices); q = P[vs]
        if (np.abs(q[:, 0]) < 0.06).all() and (q[:, 2] > SLIT_Z + 0.02).all() and (q[:, 2] < 0.68).all() and (q[:, 1] > 0.15).all():
            dn.polygon([(float(uv[l, 0] * W), float((1 - uv[l, 1]) * H)) for l in p.loop_indices], fill=255, outline=255)
    dark |= (np.asarray(nd) > 0) & ~light & isl
    # and his darker holes inside a light patch (the nostrils, the smile): light all round them
    holes = ndimage.binary_fill_holes(light) & ~light & isl & (lum < 100)
    dark |= drop_specks(holes, 12)
    out = []
    idx = ndimage.distance_transform_edt(~isl, return_distances=False, return_indices=True)
    for m in (light, dark):
        m = m[idx[0], idx[1]]   # pad outside the islands first (blurring against the black outside would eat the patches' edges along every seam)
        out.append(ndimage.gaussian_filter(m.astype(np.float32), 1.6))
    rgb = np.stack([out[0], out[1], np.zeros_like(out[0])], 2)
    Image.fromarray((np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8)).resize((TONE_RES, TONE_RES), Image.LANCZOS).save(TONE_PNG, optimize=True)
    # a fur UV and a dark-line UV, deep inside their patches
    fur = isl & ~ndimage.binary_dilation(light | dark, iterations=20)
    dist = ndimage.distance_transform_edt(fur); yx = np.unravel_index(np.argmax(dist), dist.shape)
    FUR_UV = ((yx[1] + 0.5) / W, 1 - (yx[0] + 0.5) / H)
    dist = ndimage.distance_transform_edt(dark); yx = np.unravel_index(np.argmax(dist), dist.shape)
    DARK_UV = ((yx[1] + 0.5) / W, 1 - (yx[0] + 0.5) / H)
    log('tone map', TONE_PNG, 'light px', int(light.sum()), 'dark px', int(dark.sum()), 'fur uv', FUR_UV, 'dark uv', DARK_UV)

def set_uv(ob, faces, uvv):
    """Every corner of these faces (indices) at one UV."""
    me = ob.data
    if not me.uv_layers: return
    lay = me.uv_layers.active.data
    for fi in faces:
        for l in me.polygons[fi].loop_indices: lay[l].uv = uvv

def set_tone(ob, g, b):
    me = ob.data
    me.materials.clear(); me.materials.append(BA.material(*BA.BODY_MAT))
    for p in me.polygons: p.material_index = 0; p.use_smooth = True
    for n in [a.name for a in me.color_attributes]: me.color_attributes.remove(me.color_attributes[n])
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    n = len(me.vertices)
    # alpha 0: his own skin, whose patches the game reads from the tone map (his UVs); 1: the vertex tone
    a = np.zeros(n) if HIS else np.ones(n)
    if HIS:   # his dark details come from the map; only the mouth's inside is mouth by vertex: the top and
        # bottom walls of his smile's slot (his map paints them fur-grey: the closed smile read as a fur line)
        P = np.array([v.co[:] for v in me.vertices]); N = np.array([v.normal[:] for v in me.vertices])
        x, y, z = P.T
        b = np.zeros(n)
        slot = (np.abs(x) < CORNER - 0.002) & (np.abs(z - (SLIT_Z + SLIT_CURVE * x * x)) < 0.012) & (y > 0.12) & (np.abs(N[:, 2]) > 0.6)
        b[slot] = 1.0
        log('his smile slot walls (mouth colour):', int(slot.sum()), 'verts')
    ca.data.foreach_set('color', np.stack([np.ones(n), g, b, a], axis=1).astype(np.float32).ravel())
    me.color_attributes.active_color = ca
    me.attributes.default_color_name = 'Col'
    if not HIS:
        while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])

def split(ob, keep, name):
    """Faces whose centre passes keep(c) go to a new object called name."""
    new = ob.copy(); new.data = ob.data.copy(); new.name = new.data.name = name
    BA.link(new)
    for o, want in ((ob, False), (new, True)):
        bm = bmesh.new(); bm.from_mesh(o.data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if keep(np.array(f.calc_center_median())) != want], context='FACES')
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        bm.to_mesh(o.data); bm.free()
    return new

def smooth(t):
    t = min(1.0, max(0.0, t)); return t * t * (3 - 2 * t)

def slit_z(x): return SLIT_Z + SLIT_CURVE * x * x

def jaw_weight(co, below):
    """How much of the jaw's drop a head vertex takes: all of it on the lower lip and chin, less toward the
    mouth's corners (nothing at them, so they stay joined), the back of the jaw and the neck."""
    if not below: return 0.0
    dz = max(0.0, slit_z(co.x) - co.z)
    a1 = CORNER + 1.5 * dz            # deeper under the slit, wider: the cheeks under the corners stretch too
    L = max(0.0, 1 - (co.x / a1) ** 2) ** 0.6
    return L * smooth((co.y - 0.07) / 0.10) * smooth((co.z - NECK_Z - 0.004) / 0.02)

def cut_mouth(head):
    """Talking opens the mouth in the head's own skin (Shady: the head must not split in two): cut a slit
    along his smile from corner to corner, line it with the inside of the mouth (a pocket from the lips back
    to the throat: roof, floor and back wall, dark), and give every vertex a jaw weight ('_jaw'), 1 on the
    lower lip and the chin, fading to 0 at the corners, the back of the jaw and the neck. The game moves the
    jaw weights down and forward, so the lower face stretches down as one piece and the lips part with
    their outline on them. Returns the slit's lips (for the teeth and the tongue)."""
    me = head.data
    bm = bmesh.new(); bm.from_mesh(me)
    jl = bm.verts.layers.float.new('_jaw')   # (a new layer drops the python handles to the vertices: first)
    Y_MIN = 0.12
    f = lambda co: co.z - slit_z(co.x)
    inreg = lambda co: abs(co.x) < CORNER and co.y > Y_MIN
    for v in bm.verts:   # nothing exactly on the curve
        if inreg(v.co) and abs(f(v.co)) < 2e-4: v.co.z = slit_z(v.co.x) + (2e-4 if f(v.co) >= 0 else -2e-4)
    cross = [e for e in bm.edges if inreg(e.verts[0].co) and inreg(e.verts[1].co) and f(e.verts[0].co) * f(e.verts[1].co) < 0]
    new = []
    for e in cross:
        a = e.verts[0]; fa, fb = f(a.co), f(e.verts[1].co)
        _, nv = bmesh.utils.edge_split(e, a, fa / (fa - fb))
        nv.co.z = slit_z(nv.co.x)
        new.append(nv)
    path = bmesh.ops.connect_verts(bm, verts=new)['edges']
    # the chain across the muzzle (the curve may also touch his model elsewhere: the longest piece)
    adj = {}
    for e in path:
        for v in e.verts: adj.setdefault(v, []).append(e)
    seen, chains = set(), []
    for e in path:
        if e in seen: continue
        stack, ch = [e], []; seen.add(e)
        while stack:
            x = stack.pop(); ch.append(x)
            for v in x.verts:
                for n in adj[v]:
                    if n not in seen: seen.add(n); stack.append(n)
        chains.append(ch)
    span = lambda ch: max(v.co.x for e in ch for v in e.verts) - min(v.co.x for e in ch for v in e.verts)
    chain = max(chains, key=span)
    deg = {}
    for e in chain:
        for v in e.verts: deg[v] = deg.get(v, 0) + 1
    log('mouth slit:', len(chain), 'edges, x', round(min(v.co.x for v in deg), 3), '..', round(max(v.co.x for v in deg), 3),
        '| ends', sum(1 for d in deg.values() if d == 1), 'forks', sum(1 for d in deg.values() if d > 2), '| pieces', len(chains))
    # walk the chain end to end (near the corners it runs back along the end of his smile's slot, so x
    # alone does not order it)
    key = lambda v: tuple(round(c, 5) for c in v.co)
    ends = [v for v, d in deg.items() if d == 1]
    start = min(ends, key=lambda v: v.co.x)
    order, prev, cur = [start], None, start
    while True:
        nxt = [e.other_vert(cur) for e in chain if cur in e.verts and e.other_vert(cur) is not prev]
        if not nxt: break
        prev, cur = cur, nxt[0]; order.append(cur)
    keys = [key(v) for v in order]
    bmesh.ops.split_edges(bm, edges=chain)
    at = {}
    for v in bm.verts:
        if abs(f(v.co)) < 1e-6: at.setdefault(key(v), []).append(v)
    upper, lower = [], []
    for k in keys[1:-1]:
        for v in at[k]:
            sides = {f(fc.calc_center_median()) > 0 for fc in v.link_faces}
            (upper if sides == {True} else lower).append(v)
    corner = [at[keys[0]][0], at[keys[-1]][0]]
    log('lips: upper', len(upper), 'lower', len(lower), 'corners', len(corner))
    assert len(upper) == len(lower) and len(corner) == 2, 'the slit did not cut cleanly'
    lower_set = set(lower)
    _o = np.argsort([v.co.x for v in upper]); _ux = np.array([upper[i].co.x for i in _o]); _uy = np.array([upper[i].co.y for i in _o])
    lips_back = lambda x: float(np.interp(x, _ux, _uy))
    for v in bm.verts:
        if v in lower_set: v[jl] = jaw_weight(v.co, True)
        elif v in upper or v in corner: v[jl] = 0.0
        else: v[jl] = jaw_weight(v.co, f(v.co) < 0)
    # the inside of the mouth: rings from the slit's outline back into the head, the roof rising over the
    # top lip, the floor dipping under the bottom one (both narrower further back), closed at the back
    col = bm.verts.layers.float_color.get('Col')
    from mathutils.bvhtree import BVHTree
    bm.normal_update()
    skin = BVHTree.FromBMesh(bm)   # the head's skin, to keep the pocket inside it (his chin slopes back)
    def ok(p, margin=0.004):
        loc, nrm, _, _ = skin.find_nearest(p)
        return loc is None or (p - loc).dot(nrm) <= -margin
    def inside(p, a):
        """p, or as far toward it from a (on the pocket's middle line) as stays inside his skin: shrinking
        along that line keeps the pocket's points apart (snapping them onto the skin folded faces flat)."""
        if ok(p): return p, False
        if not ok(a): return a, True
        lo, hi = 0.0, 1.0
        for _ in range(12):
            t = (lo + hi) / 2
            if ok(a.lerp(p, t)): lo = t
            else: hi = t
        return a.lerp(p, lo), True
    moved = 0
    m = len(upper)
    base = [(corner[0], 0), *[(u, 1) for u in upper], (corner[1], 0), *[(l, -1) for l in reversed(lower)]]
    lat = lambda x: math.sqrt(max(0.0, 1 - (x / CORNER) ** 2))
    prof = lambda s: math.sin(math.pi / 2 * min(1.0, s / 0.6))
    rings = [[v for v, _ in base]]
    floor_w = []
    for k in range(1, BAG_K + 1):
        s = k / BAG_K; ring = []
        for v, side in base:
            x, y, z = v.co
            h = (ROOF_H if side > 0 else FLOOR_H if side < 0 else 0.0) * side * prof(s) * lat(x)
            q, mv = inside(Vector((x * (1 - 0.35 * s), y - BAG_D * s, z + h)), Vector((x * (1 - 0.35 * s) * 0.5, y - BAG_D * s, slit_z(x * 0.5))))
            moved += mv
            nv = bm.verts.new(q)
            nv[jl] = v[jl] * (1 - FLOOR_FADE * s) if side < 0 else 0.0
            if col: nv[col] = (1.0, 1.0, 1.0, 1.0)
            ring.append(nv)
        rings.append(ring)
    bag = []
    n = len(base)
    for k in range(1, len(rings)):
        a, b = rings[k - 1], rings[k]
        for i in range(n):
            j = (i + 1) % n
            bag.append(bm.faces.new((a[i], a[j], b[j], b[i])))
    # the back wall: rows from the roof's last ring down to the floor's (each top point to the bottom point
    # at the same x), so it stretches evenly as the jaw drops
    R_ = 3; last = rings[-1]
    rows = [[last[1 + i] for i in range(m)]]
    for r in range(1, R_):
        row = []
        for i in range(m):
            a_, b_ = last[1 + i], last[n - 1 - i]; t = r / R_
            nv = bm.verts.new(a_.co.lerp(b_.co, t)); nv[jl] = a_[jl] * (1 - t) + b_[jl] * t
            if col: nv[col] = (1.0, 1.0, 1.0, 1.0)
            row.append(nv)
        rows.append(row)
    rows.append([last[n - 1 - i] for i in range(m)])
    wall = []
    for r in range(R_):
        A, B = rows[r], rows[r + 1]
        for i in range(m - 1): wall.append(bm.faces.new((A[i], A[i + 1], B[i + 1], B[i])))
        wall.append(bm.faces.new((last[0], A[0], B[0])))
        wall.append(bm.faces.new((last[m + 1], B[m - 1], A[m - 1])))
    bm.normal_update()
    # the pocket's faces look into the mouth: the roof's down
    roof = [bag[k * n + i] for k in range(BAG_K) for i in range(1, m + 1)]
    if sum(f_.normal.z for f_ in roof) > 0: bmesh.ops.reverse_faces(bm, faces=bag)
    if sum(f_.normal.y for f_ in wall) < 0: bmesh.ops.reverse_faces(bm, faces=wall)   # the back wall looks out of the mouth
    bm.normal_update()
    nm = [e for e in bm.edges if not e.is_manifold]
    log('mouth: open or doubled edges after the pocket:', len(nm))
    # the slot of his smile (its top and bottom walls and its back) is the inside of the mouth too: mouth
    # colour (where his colour map had some fur there), so the open mouth is dark all through
    for v in bm.verts:
        x, y, z = v.co
        if abs(x) < CORNER + 0.004 and abs(z - slit_z(x)) < 0.012 and y > 0.12 and v not in set(rings[1]) and col:
            if abs(v.normal.z) > 0.6 or (v.normal.y > 0.6 and y < lips_back(x) + 0.006):
                c = v[col]; v[col] = (c[0], max(c[1], 0.9), 1.0, c[3])
    bm.normal_update()
    uvl = bm.loops.layers.uv.active
    if uvl is not None and DARK_UV is not None:   # the pocket reads as the dark line on the tone map too
        for f_ in bag + wall:
            for l_ in f_.loops: l_[uvl].uv = DARK_UV
    for f_ in bm.faces: f_.smooth = True
    lips = dict(upper=[v.co.copy() for v in upper], lower=[v.co.copy() for v in lower], corners=[v.co.copy() for v in corner],
                lower_w=[v[jl] for v in lower], skin=skin)
    bm.to_mesh(me); bm.free()
    log('mouth: pocket', len(bag), 'faces,', moved, 'of its points pulled inside the skin; jaw weight > 0.5 on', int(sum(1 for a in me.attributes['_jaw'].data if a.value > 0.5)), 'verts')
    return lips

def make_teeth(lips):
    """A row of rounded teeth in the top of his smile's slot, 1.3 cm behind the top lip, sunk just above the
    slot's top (hidden while the mouth is shut; the game lowers them as it opens, so they show under the lip)."""
    up = np.array([c[:] for c in lips['upper']])
    skin = lips['skin']
    bm = bmesh.new()
    xs = np.linspace(-0.038, 0.038, 7)
    for x in xs:
        i = int(np.argmin(np.abs(up[:, 0] - x)))
        z0 = slit_z(x)
        hit = skin.ray_cast(Vector((x, float(up[i, 1]) + 0.01, z0)), Vector((0, 0, 1)), 0.03)   # the slot's top
        zw = hit[0].z if hit[0] is not None else z0 + 0.004
        front = skin.ray_cast(Vector((x, 0.5, zw + 0.004)), Vector((0, -1, 0)))   # the top lip's front
        yf = front[0].y if front[0] is not None else float(up[i, 1]) + 0.03
        h = 0.0085 * (1 - 0.25 * (abs(x) / 0.038) ** 2)
        g = bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=8, radius=1.0)['verts']
        bmesh.ops.scale(bm, vec=(0.0062, 0.004, h), verts=g)
        j = min(i + 1, len(up) - 1); k = max(i - 1, 0)
        t = up[j] - up[k]; ang = math.atan2(t[1], t[0])   # follow the lip's curve round the muzzle
        bmesh.ops.rotate(bm, verts=g, cent=(0, 0, 0), matrix=Matrix.Rotation(ang, 3, 'Z'))
        bmesh.ops.translate(bm, verts=g, vec=(x, yf - 0.013, zw + h + 0.0005))
    fwd = [lips['skin'].ray_cast(v.co, Vector((0, 1, 0)), 0.2) for v in bm.verts]
    miss = [v.co.copy() for v, r in zip(bm.verts, fwd) if r[0] is None]
    dists = sorted(r[3] for r in fwd if r[0] is not None)
    log('teeth:', len(miss), 'of', len(bm.verts), 'points see nothing in front (outside);', 'skin in front at', [round(d, 4) for d in dists[:5]], '..', round(dists[-1], 4) if dists else None)
    if miss: M = np.array([c[:] for c in miss]); log('  outside at x', M[:, 0].min().round(3), M[:, 0].max().round(3), 'z', M[:, 2].min().round(3), M[:, 2].max().round(3))
    me = bpy.data.meshes.new('SM_ApePlayer_teeth'); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    me.materials.append(BA.material('MAT_Ape_Teeth', (0.93, 0.9, 0.8), 0.35))
    return BA.link(bpy.data.objects.new('SM_ApePlayer_teeth', me))

def find_eyes(his):
    """His eyes: the dark discs high on the face mask. Returns their centres {s: xyz} and mean height."""
    P = np.array([v.co[:] for v in his.data.vertices])
    lum = texture_lum(his)
    eye_c = {}
    for s in (-1, 1):
        m = (P[:, 1] > 0.08) & (lum < 0.15) & (P[:, 2] > 0.66) & (P[:, 2] < 0.76) & (np.sign(P[:, 0]) == s)
        eye_c[s] = P[m].mean(0)
    eye_z = float((eye_c[-1][2] + eye_c[1][2]) / 2)
    log('eyes', eye_c)
    return eye_c, eye_z

def fit_hands(his, J, ape, tris=3200):
    """Our hands (from the SDF ape: open for the player, fists for the dummy) onto his wrists, his forearms
    tapered into their cuffs and his own hands cut off. Returns arms {s: joints, grip, fingers}, hands, prim names."""
    P = np.array([v.co[:] for v in his.data.vertices])
    names = [p[0] for p in ape.prims]
    arms = {}
    hands = {}
    for s in (-1, 1):
        side = 'L' if s < 0 else 'R'
        A = ape.arms[s]; H_ = J[s]
        ours = (A['wrist'] - A['elbow']) / np.linalg.norm(A['wrist'] - A['elbow'])
        his_d = (H_['wrist'] - H_['elbow']) / np.linalg.norm(H_['wrist'] - H_['elbow'])
        R3 = Vector(ours).rotation_difference(Vector(his_d)).to_matrix()
        T = Matrix.Translation(Vector(H_['wrist'])) @ R3.to_4x4() @ Matrix.Scale(HAND_S, 4) @ Matrix.Translation(-Vector(A['wrist']))
        tp = lambda p, T=T: np.array(T @ Vector(p))
        origin, Rm = A['grip']
        arms[s] = dict(shoulder=H_['shoulder'], elbow=H_['elbow'], wrist=H_['wrist'],
                       grip=(tp(origin), np.array(R3) @ Rm),
                       fingers={f: [tp(p) for p in pts] for f, pts in A['fingers'].items()},
                       hand_tip=tp(origin + Rm @ np.array([s * 0.03, -0.01, 0.0])))
        hn = [n for n in names if n.startswith((f'palm{s}', f'wrist{s}', f'index{s}_', f'big{s}_', f'thumb{s}_'))]
        h = BP.part(ape, hn, origin - 0.2, origin + 0.2, 0.0022, tris, f'SM_ApePlayer_hand_{side}')
        if HAND_FLAT != 1:   # flatter: squash along grip x (the back of the hand's normal) about the palm's middle
            Hv = np.array([v.co[:] for v in h.data.vertices]); loc = (Hv - origin) @ Rm
            loc[:, 0] = s * 0.03 + (loc[:, 0] - s * 0.03) * HAND_FLAT
            h.data.vertices.foreach_set('co', (origin + loc @ Rm.T).astype(np.float32).ravel()); h.data.update()
        h.data.transform(T)
        hands[side] = h
        if HIS:   # his hands are all coat (Shady, Dec 13: "make it the same"): no skin-coloured palms or fingers
            ca = h.data.color_attributes.get('Col')
            if ca is not None:
                c = np.zeros(len(ca.data) * 4, np.float32); ca.data.foreach_get('color', c); c = c.reshape(-1, 4)
                c[:, 1] = 0.0; c[:, 2] = 0.0
                ca.data.foreach_set('color', c.ravel())
        # where the hand's fur cuff ends up the arm, and how thick his forearm is there
        hv = np.array([v.co[:] for v in h.data.vertices]); q = hv - H_['wrist']; along = q @ his_d
        cuff = hv[along < 0.01]; rad = np.linalg.norm((cuff - H_['wrist']) - np.outer((cuff - H_['wrist']) @ his_d, his_d), axis=1)
        ring = P[np.abs((P - H_['wrist']) @ his_d) < 0.006]
        rr = np.linalg.norm((ring - H_['wrist']) - np.outer((ring - H_['wrist']) @ his_d, his_d), axis=1)
        log(side, 'cuff reaches', round(float(along.min()), 3), 'up the arm, radius', round(float(np.percentile(rad, 90)), 3),
            '| his forearm radius at the wrist', round(float(np.percentile(rr[rr < 0.1], 90)), 3))
        # taper his forearm's last 12 cm so its end fits inside the cuff
        rad_all = np.linalg.norm(q - np.outer(along, his_d), axis=1); near = np.abs(along - WRIST_CUT) < 0.006
        cuff_r = float(np.percentile(rad_all[near], 50)) if near.any() else 0.045
        me = his.data
        Q = np.array([v.co[:] for v in me.vertices]); q = Q - H_['wrist']; a = q @ his_d
        radial = q - np.outer(a, his_d); r = np.linalg.norm(radial, axis=1)
        end = (np.abs(a - WRIST_CUT) < 0.008) & (r < 0.12)
        r_end = float(np.percentile(r[end], 90))
        # (the forearm's end sits 1.5 mm proud of the wrist cone, so it reads as the arm narrowing into the hand)
        want = min(1.0, WRIST_SLIM_R / r_end)
        t = np.clip((a + 0.16) / (0.16 + WRIST_CUT), 0, 1); t = t * t * (3 - 2 * t)
        f = np.where((a > -0.16) & (r < 0.15), 1 - t * (1 - want), 1.0)
        Q = H_['wrist'] + np.outer(a, his_d) + radial * f[:, None]
        me.vertices.foreach_set('co', Q.ravel().astype(np.float32)); me.update()
        log(side, 'cuff radius', round(cuff_r, 3), 'his arm end', round(r_end, 3), '-> x', round(want, 2))
        # (Dec 22, Shady: "you made the wrist come out again") the forearm's end lies inside the back of the hand
        # and moves with it; since the hand got flatter (HAND_FLAT) its rim poked 2-6 mm out through the hand's
        # skin. Pull every point of it that isn't at least WRIST_IN deep in the hand toward the arm's line.
        from mathutils.bvhtree import BVHTree
        hb = BVHTree.FromPolygons([v.co.copy() for v in h.data.vertices], [p_.vertices[:] for p_ in h.data.polygons])
        Q = np.array([v.co[:] for v in me.vertices]); q = Q - H_['wrist']; a = q @ his_d
        radial = q - np.outer(a, his_d); r = np.linalg.norm(radial, axis=1)
        moved = 0; worst = 0.0
        for i in np.nonzero((a > WRIST_IN_FROM) & (a < WRIST_CUT + 0.01) & (r < 0.12))[0]:
            k = 1.0; base = H_['wrist'] + his_d * a[i]
            for _ in range(40):
                p_ = base + radial[i] * k
                loc, n, _, _ = hb.find_nearest(Vector(p_))
                if loc is None or (Vector(p_) - loc).dot(n) < -WRIST_IN: break
                k *= 0.97
            if k < 1.0:
                moved += 1; worst = max(worst, 1 - k); Q[i] = base + radial[i] * k
        me.vertices.foreach_set('co', Q.ravel().astype(np.float32)); me.update()
        log(side, 'forearm end kept inside the hand:', moved, 'points pulled in, up to', round(worst * 100), '%')
    # his hands off: everything past the wrist joint (inside our cuff)
    def past_wrist(c):
        for s in (-1, 1):
            d = (arms[s]['wrist'] - arms[s]['elbow']); d = d / np.linalg.norm(d)
            q = c - arms[s]['wrist']
            if q @ d > WRIST_CUT and np.linalg.norm(q - d * (q @ d)) < 0.2: return True
        return False
    gone = split(his, past_wrist, 'gone'); bpy.data.objects.remove(gone)

    return arms, hands, names

# close the open ends (neck, wrists) and the small holes his model has here and there: from inside
# (looking down in first person, or into a cuff) you see fur, not the inside of the model
def cap(ob):
    bm = bmesh.new(); bm.from_mesh(ob.data)
    edges = [e for e in bm.edges if e.is_boundary]; seen = set(); loops = []
    for e in edges:
        if e.index in seen: continue
        stack, loop = [e], []; seen.add(e.index)
        while stack:
            x = stack.pop(); loop.append(x)
            for v in x.verts:
                for n in v.link_edges:
                    if n.is_boundary and n.index not in seen: seen.add(n.index); stack.append(n)
        loops.append(loop)
    for loop in loops:
        faces = bmesh.ops.holes_fill(bm, edges=loop, sides=10000)['faces']
        faces = bmesh.ops.triangulate(bm, faces=faces)['faces']
        uvl = bm.loops.layers.uv.active
        if uvl is not None and FUR_UV is not None:   # the caps read as plain fur on the tone map
            for f_ in faces:
                for l_ in f_.loops: l_[uvl].uv = FUR_UV
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)   # the caps face out like the rest
    bm.normal_update(); bm.to_mesh(ob.data); bm.free()
    log('capped', ob.name, len(loops), 'open ends')

def his_eyes():
    """His eyes: big glossy black discs with a light grey rim (our eyeballs, black where ours are amber)."""
    if HIS: BA.EYE_COLS.update(Iris=BA.EYE_COLS['Pupil'], Sclera=(0.54, 0.535, 0.52))

def add_tuft(head, ape):
    """Our three-spike tuft on his crown, joined into the head mesh."""
    tn = ['tuft0', 'tuft1', 'tuft2']
    hz = ape.head_center[2]; hs = ape_sdf.HEAD_SCALE
    tuft = BP.part(ape, tn, (-0.15, -0.12, hz + 0.05), (0.15, 0.25, hz + 0.32), 0.003, 1800, 'tuft')
    HP = np.array([v.co[:] for v in head.data.vertices])
    top = HP[HP[:, 2] > HP[:, 2].max() - 0.03]
    ours_top = np.array([0, -0.01 * hs, hz + 0.16 * hs])
    tuft.data.transform(Matrix.Translation(Vector((0, top[:, 1].mean() - ours_top[1], HP[:, 2].max() - ours_top[2] - 0.012))))
    bpy.ops.object.select_all(action='DESELECT')
    tuft.select_set(True); head.select_set(True); bpy.context.view_layer.objects.active = head
    bpy.ops.object.join()


def main():
    BA.reset()
    his, J = load_his()
    eye_c, eye_z = find_eyes(his)
    g, b = tone_his(his, eye_z)
    if HIS: tone_map(his)
    set_tone(his, g, b)

    # ---- our ape: hands, finger bones, tuft (from the SDF), moved onto his wrists
    ape = Ape('player')
    arms, hands, names = fit_hands(his, J, ape)

    # ---- head off at the neck
    hinge = np.array([0.0, eye_c[1][1] - 0.081, SLIT_Z])
    bm = bmesh.new(); bm.from_mesh(his.data)   # a clean cut (by face centres it was ragged, and the caps bridged the notches)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, NECK_Z), plane_no=(0, 0, 1))
    bm.to_mesh(his.data); bm.free()
    head = split(his, lambda c: c[2] > NECK_Z, 'SM_ApePlayer_head')
    his.name = his.data.name = 'SM_ApePlayer_body'
    body = his
    # close the body's neck and wrist ends and the head's neck ring: from inside (looking down in first
    # person, or into a cuff) you see fur, not the inside of the model (and the small holes his model has
    # here and there)
    cap(body)
    cap(head)
    mouth_info = cut_mouth(head)
    if not HIS: add_tuft(head, ape)

    # ---- eyes: ours, at his
    for s in (-1, 1):
        c = eye_c[s].copy(); c[1] += 0.012 - EYE_R + 0.005   # the front of the ball 1.7 cm proud of his eye disc
        ape.points[f'eye{s}'] = c
    ape_sdf.EYE_R = EYE_R
    his_eyes()
    eyes = BA.add_eyes(ape, lambda side: head)
    teeth = make_teeth(mouth_info); teeth.parent = head
    # the model's own dark mouth blob (hidden in the game; the mouth parts are built there)
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=1.0)
    me = bpy.data.meshes.new('SM_ApePlayer_mouth'); bm.to_mesh(me); bm.free()
    me.materials.append(BA.material('MAT_Ape_Mouth', (0.3, 0.03, 0.05)))
    mouth = BA.link(bpy.data.objects.new('SM_ApePlayer_mouth', me))
    mouth.location = Vector((0, 0.19, SLIT_Z - 0.004)); mouth.scale = (0.05, 0.05, 0.02)

    # ---- armature (same bones and names as build_player.py)
    S0 = arms[1]['shoulder']; sh_z = float(S0[2]); cy = float(S0[1])
    BP_ = np.array([v.co[:] for v in body.data.vertices])
    torso = BP_[np.abs(BP_[:, 0]) < 0.12]
    bottom = float(torso[:, 2].min())
    split_z = sh_z - 0.115
    arm_data = bpy.data.armatures.new('RIG_ApePlayer')
    rig = BA.link(bpy.data.objects.new('RIG_ApePlayer', arm_data))
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm_data.edit_bones
    def bone(name, h, t, parent=None, connect=False):
        b_ = eb.new(name); b_.head = Vector(h); b_.tail = Vector(t)
        if parent: b_.parent = eb[parent]; b_.use_connect = connect
        return b_
    bone('chest', (0, cy, split_z), (0, cy, sh_z + 0.08))
    bone('belly', (0, cy, split_z), (0, cy + 0.008, bottom + 0.02), 'chest')
    for s in (-1, 1):
        side = 'L' if s < 0 else 'R'
        A = arms[s]
        bone(f'upperarm_{side}', A['shoulder'], A['elbow'], 'chest')
        fb = bone(f'forearm_{side}', A['elbow'], A['wrist'], f'upperarm_{side}', True)
        bone(f'ftwist_{side}', A['elbow'], A['wrist'], f'upperarm_{side}').roll = fb.roll
        bone(f'hand_{side}', A['wrist'], A['hand_tip'])
        for f, pts in A['fingers'].items():
            for i in range(3):
                bone(f'{f}{i}_{side}', pts[i], pts[i + 1], f'hand_{side}' if i == 0 else f'{f}{i - 1}_{side}', i > 0)
    bpy.ops.object.mode_set(mode='OBJECT')

    import bind_mesh
    def bind(mesh, bones):
        for b_ in arm_data.bones: b_.use_deform = b_.name in bones
        log('bind', mesh.name, bind_mesh.run(armature='RIG_ApePlayer', meshes=[mesh.name], method='auto', limit=4))
    bind(body, {'chest', 'belly', 'upperarm_L', 'forearm_L', 'upperarm_R', 'forearm_R', 'hand_L', 'hand_R'})
    # the neck and the tops of the shoulders next to it stay with the chest: on the arm bones they rose ~4 cm
    # into the head (and the open mouth) when the arms hang down
    ci = vg['chest'].index if 'chest' in (vg := {g_.name: g_ for g_ in body.vertex_groups}) else None
    arm_g = {vg[n].index for n in ('upperarm_L', 'upperarm_R') if n in vg}
    moved_n = 0
    for v in body.data.vertices:
        x_, _, z_ = v.co
        if z_ < NECK_Z - 0.05: continue
        keep = max(smooth((abs(x_) - 0.1) / 0.1), smooth((NECK_Z - 0.012 - z_) / 0.035))
        if keep >= 1: continue
        gone = 0.0
        for g_ in v.groups:
            if g_.group in arm_g:
                gone += g_.weight * (1 - keep); body.vertex_groups[g_.group].add([v.index], g_.weight * keep, 'REPLACE')
        if gone > 1e-4:
            cw = next((g_.weight for g_ in v.groups if g_.group == ci), 0.0)
            vg['chest'].add([v.index], cw + gone, 'REPLACE'); moved_n += 1
    log('neck kept on the chest:', moved_n, 'verts')
    # the wrist, as in build_player.py: the forearm's end inside the cuff moves with the hand, then the twist
    # bone over 4 cm (the wrist joint), then the forearm bone over 10 cm (a straight, twisting forearm)
    vg = {g_.name: g_ for g_ in body.vertex_groups}
    for side in 'LR':
        if f'ftwist_{side}' not in vg: vg[f'ftwist_{side}'] = body.vertex_groups.new(name=f'ftwist_{side}')
    Sm = lambda t: t * t * (3 - 2 * t)
    for s in (-1, 1):
        side = 'L' if s < 0 else 'R'
        Wp, El = arms[s]['wrist'], arms[s]['elbow']
        ax = (El - Wp) / np.linalg.norm(El - Wp)
        hg, tg = vg[f'hand_{side}'], vg[f'ftwist_{side}']
        for v in body.data.vertices:
            q = np.array(v.co) - Wp; d = q @ ax
            if d > 0.17 or d < -0.06 or np.linalg.norm(q - ax * d) > 0.1: continue
            # (slim wrist, Dec 16: the bend is AT the wrist joint: hand only past it, hand -> twist over its 3 cm,
            # twist -> forearm over the next 10 cm; it was hand to 3 cm up the arm, which bent the slim forearm itself)
            a = Sm(float(np.clip((d + 0.005) / 0.03, 0, 1))); bb = Sm(float(np.clip((d - 0.025) / 0.1, 0, 1)))
            wh, wt = 1 - a, a * (1 - bb)
            others = [(g_.group, g_.weight) for g_ in v.groups if g_.group not in (hg.index, tg.index)]
            tot = sum(w for _, w in others); rest = 1 - wh - wt
            for gi, w in others: body.vertex_groups[gi].add([v.index], w / tot * rest if tot > 0 else 0.0, 'REPLACE')
            if tot <= 0 and rest > 0: vg[f'forearm_{side}'].add([v.index], rest, 'REPLACE')
            for g_, w in ((hg, wh), (tg, wt)):
                if w > 1e-4: g_.add([v.index], w, 'REPLACE')
                else: g_.remove([v.index])
    for side, h in hands.items():
        bind(h, {b_.name for b_ in arm_data.bones if b_.name.endswith('_' + side) and not b_.name.startswith(('upperarm', 'forearm', 'ftwist'))})
    for b_ in arm_data.bones: b_.use_deform = True
    if not os.environ.get('NO_AO'):
        import bake_ao
        bake_ao.bake([body], strength=0.7, occluders=[body, head])
        bake_ao.bake([head], strength=0.7, occluders=[head, teeth, *eyes])
        for h in hands.values(): bake_ao.bake([h], strength=0.7, occluders=[h])

    objs = [rig, body, head, mouth, teeth, *hands.values(), *eyes]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=OUT + '.glb', export_format='GLB', use_selection=True, export_yup=True,
                              export_apply=False, export_normals=True, export_materials='EXPORT', export_texcoords=HIS,
                              export_skins=True, export_animations=False, export_def_bones=False,
                              export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_attributes=True)
    # how far in front of the eyes the lips are, against our ape's 6.8 cm: the mouth parts move by the difference
    LP = np.array([c[:] for c in mouth_info['lower']])
    mouth_z = -(float(LP[:, 1].max()) - float(ape.points['eye1'][1]) - 0.068)
    y = BA.y_up
    eyes_mid = (ape.points['eye-1'] + ape.points['eye1']) / 2
    eyes_mid = np.array([0.0, eyes_mid[1], eye_z])
    ref = Ape('player')
    # the tongue (built in the game): it lies on the mouth's floor, its root in the back wall; it slides out
    # over the bottom lip and down the chin. Points in the head frame; jaw weights to ride on the jaw.
    hf = lambda p: [float(p[0]), float(p[2] - eye_z), float(-(p[1] - eyes_mid[1]))]
    i0 = int(np.argmin(np.abs(LP[:, 0]))); lip = LP[i0]; w0 = float(mouth_info['lower_w'][i0])
    prof = lambda s_: math.sin(math.pi / 2 * min(1.0, s_ / 0.6))
    floor_at = lambda s_: np.array([0.0, lip[1] - BAG_D * s_, slit_z(0) - FLOOR_H * prof(s_)])
    sk = mouth_info['skin']
    def front(z):   # his face's front at x = 0, height z
        hit = sk.ray_cast(Vector((0.0, 0.5, z)), Vector((0, -1, 0)))
        return np.array(hit[0][:]) if hit[0] is not None else None
    lows = [front(z) for z in np.arange(slit_z(0) - 0.02, slit_z(0) - 0.002, 0.001)]
    lipf = max((p for p in lows if p is not None), key=lambda p: p[1])   # the bottom lip's front
    top = sk.ray_cast(Vector((0.0, (lip[1] + lipf[1]) / 2, slit_z(0))), Vector((0, 0, -1)), 0.03)[0]   # the slot's floor
    floor_z = top.z if top is not None else lip[2] - 0.004
    TH = 0.006   # half the tongue's thickness: its centreline rides that far above what it lies on
    up_ = np.array([0, 0, TH])
    chin = front(lipf[2] - 0.03)
    rest_path = [floor_at(1.0) + np.array([0, -0.012, 0.004]), floor_at(0.55) + up_ + np.array([0, 0, 0.002]), floor_at(0.12) + up_]
    out_path = [rest_path[0], floor_at(0.55) + up_, np.array([0, lip[1] + 0.002, floor_z + TH]), np.array([0, lipf[1] - 0.006, floor_z + TH]),
                lipf + np.array([0, 0.008, -0.004]), np.array([0, max(lipf[1] - 0.002, (chin[1] if chin is not None else lipf[1]) + 0.012), lipf[2] - 0.03])]
    tongue = {'rest': [hf(p) for p in rest_path], 'out': [hf(p) for p in out_path], 'slit': hf(lip),
              'halfW': 0.027, 'thick': 2 * TH, 'wSlit': w0, 'wBack': w0 * max(0.0, 1 - FLOOR_FADE * 1.2)}
    log('tongue: slit', np.round(lip, 3), 'lip front', np.round(lipf, 3), 'slot floor z', round(floor_z, 3), 'chin', np.round(chin, 3) if chin is not None else None)
    meta = {
        'eyes': y(list(eyes_mid)),
        'jaw_hinge': y(list(hinge)),
        'arm_upper': float(np.linalg.norm(arms[1]['elbow'] - arms[1]['shoulder'])),
        'arm_lower': float(np.linalg.norm(arms[1]['wrist'] - arms[1]['elbow'])),
        'grips': {('L' if s < 0 else 'R'): {'origin': y(list(arms[s]['grip'][0])),
                                             'x': y(list(arms[s]['grip'][1][:, 0])), 'y': y(list(arms[s]['grip'][1][:, 1])),
                                             'z': y(list(arms[s]['grip'][1][:, 2]))} for s in (-1, 1)},
        'shoulders': {('L' if s < 0 else 'R'): y(list(arms[s]['shoulder'])) for s in (-1, 1)},
        # (on his forearm's slim end, which is over our thin wrist: WRIST_SLIM_R about the wrist's line)
        'watch': {'y': 0.105 * HAND_S, 'surface_x': max(BP.wrist_surface(ref, names, 1, 0.105) * HAND_S, 0.029 * HAND_S + WRIST_SLIM_R + 0.004), 'axis_x': 0.029 * HAND_S},
        'hud': {'y': 0.125 * HAND_S, 'surface_x': min(BP.wrist_surface(ref, names, -1, 0.125) * HAND_S, -(0.029 * HAND_S + WRIST_SLIM_R + 0.009))},
        # the head, in the head frame (origin between the eyes, y up, z back), for the game's mouth and neck
        'head': {
            'slitY': SLIT_Z - eye_z,
            'mouthW': 0.078,
            'neckSkin': [NECK_Z - eye_z - 0.002, SLIT_Z - eye_z - 0.02],
            'cheek': {'x': JAW_W - 0.017, 'z': 0.03, 'yLo': NECK_Z - eye_z + 0.012, 'yHi': SLIT_Z - eye_z + 0.03},
            'mouthZ': mouth_z,
            'neckFlatY': None,
            'tongue': tongue,
        },
        'wrist': 'slim',   # the game leaves our hand's cuff as it is (taperWristCuff was for the old fur cuff)
        'belly_len': float(split_z - bottom - 0.02),
        'body_fwd': 0.0,   # his head sits right on his torso: the body stays under it as modelled (the SDF ape's hangs 4 cm forward)
        'source': 'Shady (made with Tripo)',
    }
    with open(OUT + '.json', 'w') as f: json.dump(meta, f, indent=1, default=float)
    log('tris', {o.name: len(o.data.polygons) for o in objs if o.type == 'MESH'})
    log('wrote', OUT + '.glb', os.path.getsize(OUT + '.glb'))
    if os.environ.get('SAVE_BLEND'): bpy.ops.wm.save_as_mainfile(filepath=os.environ['SAVE_BLEND'])

if __name__ == '__main__':
    main()

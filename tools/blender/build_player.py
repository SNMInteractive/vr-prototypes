"""Build the player's own ape (03-ape-gore-playground/assets/ape-player.glb + .json) with headless Blender.

    python3 tools/blender/build_player.py

Same body as the dummies (ape_sdf.Ape('player'): shorter torso, arms out at 60 degrees, open
three-finger hands built in WebXR grip space), meshed as separate overlapping parts so each can move
on its own in the game:
  SM_ApePlayer_body    torso and arms, skinned (chest, belly, upper arm, forearm bones)
  SM_ApePlayer_hand_L/R  hands, skinned (hand bone + thumb, index and big finger, three joints each)
  SM_ApePlayer_head / _jaw / _mouth and the eyes: rigid; the game moves the head with the headset and
                       swings the jaw open when you talk.
Rigging follows the repo's blender-character-rigging skill: one armature (RIG_ApePlayer), automatic
(bone heat) weights through its bind_mesh.py, limited to 4 influences and normalised.
"""
import bpy, bmesh, sys, os, json, copy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, '..', '..', '.claude', 'skills', 'blender-character-rigging', 'scripts'))
import build_ape as BA
from ape_sdf import Ape, HEAD_SCALE, WRIST_R

OUT = os.path.join(BA.OUT_DIR, 'ape-player')

def subset(ape, names, cuts=False):
    s = copy.copy(ape)
    s.prims = [p for p in ape.prims if p[0] in names]
    s.cuts = list(ape.cuts) if cuts else []
    return s

def part(ape, names, lo, hi, step, tris, name, cuts=False, extra=(), voxel=None):
    sub = subset(ape, names, cuts)
    sub.prims += list(extra)
    BA.STEP, BA.TARGET_TRIS = step, (10 ** 9 if voxel else tris)
    ob = BA.body_mesh(sub, lo, hi, name)
    if voxel:
        remesh_even(ob, voxel)
    BA.assign_tone(ob, sub)
    return ob

def remesh_even(ob, voxel):
    """Even, quad-dominant topology for a skinned part (voxel remesh of the smoothed surface). A
    decimated mesh has long thin triangles across the arms that fold into dark creases when the
    elbow bends and the wrist turns; evenly sized quads bend and twist smoothly."""
    r = ob.modifiers.new('remesh', 'REMESH')
    r.mode = 'VOXEL'; r.voxel_size = voxel; r.adaptivity = 0.0; r.use_smooth_shade = True
    BA.apply_modifiers(ob)
    for p in ob.data.polygons:
        p.use_smooth = True
    BA.log(ob.name, 'voxel remesh', voxel, len(ob.data.vertices), 'verts', len(ob.data.polygons), 'faces')

def split_faces(ob, keep_fn, name):
    """Move the faces whose centre passes keep_fn into a new object called name."""
    new = ob.copy(); new.data = ob.data.copy(); new.name = name; new.data.name = name
    BA.link(new)
    for o, want in ((ob, False), (new, True)):
        bm = bmesh.new(); bm.from_mesh(o.data)
        dead = [f for f in bm.faces if keep_fn(np.array(f.calc_center_median())) != want]
        bmesh.ops.delete(bm, geom=dead, context='FACES')
        bm.to_mesh(o.data); bm.free()
    return new

def wrist_surface(ape, names, s, y):
    """Grip-space x of the hand's outer surface (back of the hand side) at distance y up the wrist."""
    sub = subset(ape, [n for n in names if n.startswith((f'palm{s}', f'wrist{s}', f'index{s}_', f'big{s}_', f'thumb{s}_'))])
    origin, R = ape.arms[s]['grip']
    xs = np.linspace(0.0, 0.12, 1201) * s
    P = origin + np.stack([xs, np.full_like(xs, y), np.zeros_like(xs)], axis=1) @ R.T
    inside = np.where(sub.eval(P) < 0)[0]
    return float(xs[inside.max()])

def main():
    BA.reset()
    ape = Ape('player')
    names = [p[0] for p in ape.prims]
    trunk = ['hips', 'belly', 'chest', 'shoulder-1', 'shoulder1', 'neck']
    head = sorted(ape.head_prims) + ['neck']
    hs = HEAD_SCALE
    arms = [n for n in names if n.startswith(('upper', 'fore'))]
    body = part(ape, trunk + arms, (-0.95, -0.3, -0.06), (0.95, 0.3, 0.75), 0.004, 0, 'SM_ApePlayer_body',
                voxel=float(os.environ.get('BODY_VOXEL', '0.016')))
    hz = ape.head_center[2]
    headob = part(ape, head, (-0.27, -0.24, hz - 0.3), (0.27, 0.3, hz + 0.3), 0.003, 6500, 'SM_ApePlayer_head', cuts=True)
    # the jaw: the chin and lower muzzle below the mouth slit, in front of the hinge
    hinge = ape.points['jaw_hinge']; mz = ape.mouth_center[2]
    jaw = split_faces(headob, lambda c: c[2] < mz and c[1] > hinge[1] - 0.01 and abs(c[0]) < 0.11 * hs and c[2] > hz - 0.2 * hs, 'SM_ApePlayer_jaw')
    # dark mouth inside, seen when the jaw drops
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=1.0)
    me = bpy.data.meshes.new('SM_ApePlayer_mouth'); bm.to_mesh(me); bm.free()
    me.materials.append(BA.material('MAT_Ape_Mouth', (0.3, 0.03, 0.05)))
    mouth = BA.link(bpy.data.objects.new('SM_ApePlayer_mouth', me))
    mouth.location = Vector((0, 0.115 * hs, mz - 0.004)); mouth.scale = (0.058 * hs, 0.07 * hs, 0.024 * hs)
    hands = {}
    for s in (-1, 1):
        side = 'L' if s < 0 else 'R'
        origin, R = ape.arms[s]['grip']
        G = lambda v, o=origin, R=R: o + R @ np.array(v, float)
        hn = [n for n in names if n.startswith((f'palm{s}', f'wrist{s}', f'index{s}_', f'big{s}_', f'thumb{s}_'))]
        c = origin
        hands[side] = part(ape, hn, c - 0.2, c + 0.2, 0.0022, 3200, f'SM_ApePlayer_hand_{side}')
    eyes = BA.add_eyes(ape, lambda side: headob)

    # ---- armature: chest is the root; belly hangs down from it; arms from the shoulders; hands are their own roots
    arm_data = bpy.data.armatures.new('RIG_ApePlayer')
    rig = BA.link(bpy.data.objects.new('RIG_ApePlayer', arm_data))
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm_data.edit_bones
    def bone(name, head, tail, parent=None, connect=False):
        b = eb.new(name); b.head = Vector(head); b.tail = Vector(tail)
        if parent: b.parent = eb[parent]; b.use_connect = connect
        return b
    sh_z = ape.arms[1]['shoulder'][2]
    bone('chest', (0, -0.01, 0.38), (0, -0.01, sh_z + 0.08))
    bone('belly', (0, -0.01, 0.38), (0, 0.0, 0.05), 'chest')
    for s in (-1, 1):
        side = 'L' if s < 0 else 'R'
        A = ape.arms[s]
        bone(f'upperarm_{side}', A['shoulder'], A['elbow'], 'chest')
        fb = bone(f'forearm_{side}', A['elbow'], A['wrist'], f'upperarm_{side}', True)
        # twist bone: lies along the forearm and turns with the hand's roll but never bends with it, so the
        # forearm twists smoothly and stays straight (a bent wrist bends at the wrist, not along the arm)
        bone(f'ftwist_{side}', A['elbow'], A['wrist'], f'upperarm_{side}').roll = fb.roll
        origin, R = A['grip']
        G = lambda v, o=origin, R=R: o + R @ np.array(v, float)
        bone(f'hand_{side}', A['wrist'], G((s * 0.03, -0.01, 0)))
        for f, pts in A['fingers'].items():
            for i in range(3):
                bone(f'{f}{i}_{side}', pts[i], pts[i + 1], f'hand_{side}' if i == 0 else f'{f}{i - 1}_{side}', i > 0)
    bpy.ops.object.mode_set(mode='OBJECT')

    import bind_mesh
    def bind(mesh, bones):
        for b in arm_data.bones: b.use_deform = b.name in bones
        r = bind_mesh.run(armature='RIG_ApePlayer', meshes=[mesh.name], method='auto', limit=4)
        BA.log('bind', mesh.name, r)
    # the hand bones take the last few cm of the forearm, so the wrist turns with the hand (and stays under the watch)
    bind(body, {'chest', 'belly', 'upperarm_L', 'forearm_L', 'upperarm_R', 'forearm_R', 'hand_L', 'hand_R'})
    # bone heat leaves the hand bones only a little of the forearm; set the wrist up by hand: the forearm's
    # end inside the hand's furry wrist moves with the hand (no seam, no gap, nothing poking through under
    # the watch); just above the fur cuff it hands over to the twist bone in 4 cm (that is the wrist joint:
    # the only place a bent wrist bends), and over the next 10 cm to the forearm bone. The twist bone and
    # the forearm bone lie on the same line, so that stretch only spreads the turn: the forearm stays straight.
    vg = {g.name: g for g in body.vertex_groups}
    for s in (-1, 1):
        name = f'ftwist_{"L" if s < 0 else "R"}'
        if name not in vg: vg[name] = body.vertex_groups.new(name=name)
    S = lambda t: t * t * (3 - 2 * t)
    for s in (-1, 1):
        side = 'L' if s < 0 else 'R'
        Wp, El = ape.arms[s]['wrist'], ape.arms[s]['elbow']
        ax = (El - Wp) / np.linalg.norm(El - Wp)
        hg, tg = vg[f'hand_{side}'], vg[f'ftwist_{side}']
        n = 0
        for v in body.data.vertices:
            q = np.array(v.co) - Wp
            d = q @ ax
            if d > 0.17 or d < -0.06 or np.linalg.norm(q - ax * d) > 0.09:
                continue
            a = S(float(np.clip((d - 0.03) / 0.04, 0.0, 1.0)))      # 0 in the cuff, 1 above the wrist joint
            b = S(float(np.clip((d - 0.07) / 0.1, 0.0, 1.0)))       # twist fades into the forearm bone
            wh, wt = 1.0 - a, a * (1.0 - b)
            others = [(g.group, g.weight) for g in v.groups if g.group not in (hg.index, tg.index)]
            tot = sum(w for _, w in others)
            rest = 1.0 - wh - wt
            for gi, w in others:
                body.vertex_groups[gi].add([v.index], w / tot * rest if tot > 0 else 0.0, 'REPLACE')
            if tot <= 0 and rest > 0: vg[f'forearm_{side}'].add([v.index], rest, 'REPLACE')
            for g, w in ((hg, wh), (tg, wt)):
                if w > 1e-4: g.add([v.index], w, 'REPLACE')
                else: g.remove([v.index])
            n += 1
        BA.log('wrist blend', side, n, 'verts')
    for side, h in hands.items():
        bind(h, {b.name for b in arm_data.bones if b.name.endswith('_' + side) and not b.name.startswith(('upperarm', 'forearm'))})
    for b in arm_data.bones: b.use_deform = True
    if not os.environ.get('NO_AO'):
        import bake_ao
        # the hands move away from the arms in the game: bake each on its own so neither keeps the other's shadow
        bake_ao.bake([body], strength=0.7, occluders=[body, headob, jaw])
        bake_ao.bake([headob, jaw], strength=0.7, occluders=[headob, jaw, *eyes])
        for h in hands.values():
            bake_ao.bake([h], strength=0.7, occluders=[h])

    objs = [rig, body, headob, jaw, mouth, *hands.values(), *eyes]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=OUT + '.glb', export_format='GLB', use_selection=True, export_yup=True,
                              export_apply=False, export_normals=True, export_materials='EXPORT', export_texcoords=False,
                              export_skins=True, export_animations=False, export_def_bones=False,
                              export_vertex_color='ACTIVE', export_all_vertex_colors=False)
    y = BA.y_up
    meta = {
        'eyes': y(list((ape.points['eye-1'] + ape.points['eye1']) / 2)),
        'jaw_hinge': y(list(hinge)),
        'arm_upper': float(np.linalg.norm(ape.arms[1]['elbow'] - ape.arms[1]['shoulder'])),
        'arm_lower': float(np.linalg.norm(ape.arms[1]['wrist'] - ape.arms[1]['elbow'])),
        'grips': {('L' if s < 0 else 'R'): {'origin': y(list(ape.arms[s]['grip'][0])),
                                             'x': y(list(ape.arms[s]['grip'][1][:, 0])), 'y': y(list(ape.arms[s]['grip'][1][:, 1])),
                                             'z': y(list(ape.arms[s]['grip'][1][:, 2]))} for s in (-1, 1)},
        'shoulders': {('L' if s < 0 else 'R'): y(list(ape.arms[s]['shoulder'])) for s in (-1, 1)},
        # where the watch (right hand, back of the wrist) and the HUD (left hand) sit on the furry wrist, in grip space
        'watch': {'y': 0.105, 'surface_x': wrist_surface(ape, names, 1, 0.105), 'axis_x': 0.029},
        'hud': {'y': 0.125, 'surface_x': wrist_surface(ape, names, -1, 0.125)},
    }
    with open(OUT + '.json', 'w') as f:
        json.dump(meta, f, indent=1)
    BA.log('tris', {o.name: len(o.data.polygons) for o in objs if o.type == 'MESH'})
    BA.log('wrote', OUT + '.glb', os.path.getsize(OUT + '.glb'))

if __name__ == '__main__':
    main()

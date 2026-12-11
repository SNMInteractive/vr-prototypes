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
from ape_sdf import Ape

OUT = os.path.join(BA.OUT_DIR, 'ape-player')

def subset(ape, names, cuts=False):
    s = copy.copy(ape)
    s.prims = [p for p in ape.prims if p[0] in names]
    s.cuts = list(ape.cuts) if cuts else []
    s.regions = list(ape.regions) if cuts else []
    return s

def part(ape, names, lo, hi, step, tris, name, cuts=False, extra=()):
    sub = subset(ape, names, cuts)
    sub.prims += list(extra)
    BA.STEP, BA.TARGET_TRIS = step, tris
    ob = BA.body_mesh(sub, lo, hi, name)
    BA.assign_tags(ob, sub)
    return ob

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

def main():
    BA.reset()
    ape = Ape('player')
    names = [p[0] for p in ape.prims]
    trunk = ['hips', 'belly', 'chest', 'traps', 'delt-1', 'pec-1', 'delt1', 'pec1', 'neck', 'bellypatch']
    head = ['cranium', 'crest', 'brow', 'cheek-1', 'ear-1', 'cheek1', 'ear1', 'muzzle', 'jaw', 'neck']
    arms = [n for n in names if n.startswith(('upper', 'fore'))]
    body = part(ape, trunk + arms, (-0.95, -0.3, -0.06), (0.95, 0.3, 0.75), 0.004, 7000, 'SM_ApePlayer_body')
    hz = ape.head_center[2]
    headob = part(ape, head, (-0.2, -0.22, hz - 0.3), (0.2, 0.26, hz + 0.2), 0.003, 5000, 'SM_ApePlayer_head', cuts=True)
    # the jaw: the chin and lower muzzle below the mouth slit, in front of the hinge
    hinge = ape.points['jaw_hinge']; mz = ape.mouth_center[2]
    jaw = split_faces(headob, lambda c: c[2] < mz and c[1] > hinge[1] - 0.01 and abs(c[0]) < 0.085 and c[2] > hz - 0.2, 'SM_ApePlayer_jaw')
    # dark mouth inside, seen when the jaw drops
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=1.0)
    me = bpy.data.meshes.new('SM_ApePlayer_mouth'); bm.to_mesh(me); bm.free()
    me.materials.append(BA.material(*BA.TAG_MATS['mouth']))
    mouth = BA.link(bpy.data.objects.new('SM_ApePlayer_mouth', me))
    mouth.location = Vector((0, 0.1, mz - 0.004)); mouth.scale = (0.05, 0.065, 0.022)
    hands = {}
    for s in (-1, 1):
        side = 'L' if s < 0 else 'R'
        origin, R = ape.arms[s]['grip']
        G = lambda v, o=origin, R=R: o + R @ np.array(v, float)
        cuff = (f'cuff{s}', 'fur', lambda p, a=G((s * 0.028, 0.085, 0)), b=G((s * 0.028, 0.13, 0)): __import__('ape_sdf').sd_round_cone(p, a, b, 0.043, 0.045), 0.02)
        hn = [n for n in names if n.startswith((f'palm{s}', f'handback{s}', f'index{s}_', f'big{s}_', f'thumb{s}_'))]
        c = origin
        hands[side] = part(ape, hn, c - 0.16, c + 0.16, 0.0022, 2600, f'SM_ApePlayer_hand_{side}', extra=[cuff])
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
        bone(f'forearm_{side}', A['elbow'], A['wrist'], f'upperarm_{side}', True)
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
    bind(body, {'chest', 'belly', 'upperarm_L', 'forearm_L', 'upperarm_R', 'forearm_R'})
    for side, h in hands.items():
        bind(h, {b.name for b in arm_data.bones if b.name.endswith('_' + side) and not b.name.startswith(('upperarm', 'forearm'))})
    for b in arm_data.bones: b.use_deform = True

    objs = [rig, body, headob, jaw, mouth, *hands.values(), *eyes]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=OUT + '.glb', export_format='GLB', use_selection=True, export_yup=True,
                              export_apply=False, export_normals=True, export_materials='EXPORT', export_texcoords=False,
                              export_skins=True, export_animations=False, export_def_bones=False)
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
    }
    with open(OUT + '.json', 'w') as f:
        json.dump(meta, f, indent=1)
    BA.log('tris', {o.name: len(o.data.polygons) for o in objs if o.type == 'MESH'})
    BA.log('wrote', OUT + '.glb', os.path.getsize(OUT + '.glb'))

if __name__ == '__main__':
    main()

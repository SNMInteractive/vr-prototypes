"""Organs and inner skeleton for the dummy apes, from Z-Anatomy (CC BY-SA 4.0, derived from
BodyParts3D, CC BY-SA 2.1 Japan). See 03-ape-gore-playground/assets/LICENSE-organs.md.

    python3 tools/blender/build_organs.py /path/to/Z-Anatomy/Startup.blend

Picks the organs out of the atlas, applies their modifiers, decimates them hard for Quest, fits them
into the dummy ape's chest/belly cavity and skull (same space as build_ape.py: metres, +Z up, the ape
faces +Y, its left is -X) and splits anything on the middle line into left and right halves with a
closed cut face, so a ripped dummy shows sliced organs. Writes assets/ape-organs.glb.
"""
import bpy, bmesh, sys, os, json, math
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(REPO, '03-ape-gore-playground', 'assets', 'ape-organs.glb')
SRC = sys.argv[-1] if sys.argv[-1].endswith('.blend') else '/tmp/za/x/Z-Anatomy/Startup.blend'

def log(*a): print('[build_organs]', *a, flush=True)

# organ -> (source objects, material, triangle budget for the whole organ)
ORGANS = {
    'heart': (['Left atrium', 'Left ventricle', 'Right atrium', 'Right ventricle', 'Pulmonary trunk'], 'Heart', 1800),
    'lung_l': (['Superior lobe of left lung', 'Inferior lobe of left lung'], 'Lung', 1000),
    'lung_r': (['Superior lobe of right lung', 'Middle lobe of right lung', 'Inferior lobe of right lung'], 'Lung', 1100),
    'liver': (['Liver'], 'Liver', 1100),
    'gallbladder': (['Gallbladder'], 'Gall', 120),
    'stomach': (['Stomach'], 'Stomach', 650),
    'spleen': (['Spleen'], 'Spleen', 300),
    'pancreas': (['Pancreas'], 'Pancreas', 400),
    'kidney_l': (['Kidney.l'], 'Kidney', 300),
    'kidney_r': (['Kidney.r'], 'Kidney', 300),
    'duodenum': (['Duodenum'], 'Gut', 300),
    'colon': (['Ascending colon', 'Transverse colon', 'Descending colon', 'Sigmoid colon', 'Vermiform appendix'], 'Colon', 1300),
    'bladder': (['Urinary bladder'], 'Bladder', 200),
    'trachea': (['Trachea'], 'Trachea', 300),
    'spine': (['Vertebra C3', 'Vertebra C4', 'Vertebra C5', 'Vertebra C6', 'Vertebra C7'] + [f'Vertebra T{i}' for i in range(1, 13)] +
              [f'Vertebra L{i}' for i in range(1, 6)] + ['Sacrum'], 'Bone', 3000),
    'sternum': (['Manubrium of sternum', 'Body of sternum', 'Xiphoid process'], 'Bone', 260),
}
RIB_NAMES = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh', 'Twelfth']
for side in ('l', 'r'):
    ORGANS[f'ribs_{side}'] = ([f'{n} rib.{side}' for n in RIB_NAMES], 'Bone', 1500)
    ORGANS[f'cartilage_{side}'] = ([f'Costal cartilage of {n.lower()} rib.{side}' for n in RIB_NAMES[:10]], 'Cartilage', 400)
BRAIN_SKIP = ('white matter', 'nucleus', 'ventric', 'corpus', 'fornix', 'thalam', 'hippocamp', 'amygd', 'caudate', 'putamen',
              'globus', 'claustrum', 'commissure', 'septum', 'capsule', 'radiation', 'tract', 'fasciculus', 'stria', 'body', 'gland')

MAT_RGB = {
    'Heart': (0.45, 0.06, 0.07), 'Lung': (0.78, 0.42, 0.45), 'Liver': (0.36, 0.08, 0.06), 'Gall': (0.25, 0.4, 0.12),
    'Stomach': (0.8, 0.5, 0.45), 'Spleen': (0.4, 0.1, 0.18), 'Pancreas': (0.85, 0.65, 0.42), 'Kidney': (0.42, 0.12, 0.08),
    'Gut': (0.85, 0.55, 0.48), 'Colon': (0.75, 0.48, 0.4), 'Bladder': (0.85, 0.72, 0.5), 'Trachea': (0.85, 0.75, 0.68),
    'Bone': (0.9, 0.85, 0.72), 'Cartilage': (0.78, 0.82, 0.86), 'Brain': (0.85, 0.66, 0.66), 'SmallIntestine': (0.88, 0.58, 0.5),
}
MATS = {}
def mat(name):
    if name not in MATS:
        m = bpy.data.materials.new('MAT_Organ_' + name)
        m.use_nodes = True
        m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*MAT_RGB.get(name.replace('_Cut', ''), (0.6, 0.2, 0.2)), 1)
        MATS[name] = m
    return MATS[name]

# human atlas space -> dummy ape space. Turn to face +Y (the atlas faces -Y), then fit the boxes.
def torso_map(p):
    x, y, z = -p[0], -p[1], p[2]
    return Vector((x * 1.36, (y - 0.015) * 1.1 + 0.0, 0.06 + (z - 0.83) * 0.935))

sys.path.insert(0, HERE)
from ape_sdf import Ape
APE = Ape('dummy')
BRAIN_C, BRAIN_S = APE.brain['center'], APE.brain['scale']

def brain_map(p, c):
    """Cortex centre onto the ape's brain centre, scaled to fill its (big, cartoon) skull."""
    x, y, z = -p[0], -p[1], p[2]
    return Vector((x * BRAIN_S + BRAIN_C[0], (y + c[1]) * BRAIN_S + BRAIN_C[1], (z - c[2]) * BRAIN_S + BRAIN_C[2]))

def evaluated_copy(names, mapper):
    """Join evaluated copies of the named objects into one bmesh, mapped into ape space."""
    dg = bpy.context.evaluated_depsgraph_get()
    bm = bmesh.new()
    found = 0
    for n in names:
        o = bpy.data.objects.get(n)
        if o is None or o.type != 'MESH':
            log('missing', n); continue
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        me.transform(o.matrix_world)
        for v in me.vertices:
            v.co = mapper(v.co)
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
        found += 1
    # flipping x mirrors the mesh: turn the faces back out
    bmesh.ops.reverse_faces(bm, faces=bm.faces)
    return bm, found

def to_object(bm, name, material):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    me.materials.append(mat(material))
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o

def remesh_decimate(o, tris, voxel=None):
    if voxel:
        r = o.modifiers.new('remesh', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = voxel; r.adaptivity = 0
    apply(o)
    n = max(1, len(o.data.polygons))
    tri_count = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if tri_count > tris:
        d = o.modifiers.new('dec', 'DECIMATE'); d.ratio = tris / tri_count
        apply(o)
    for p in o.data.polygons: p.use_smooth = True

def apply(o):
    if not o.modifiers: return
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    old = o.data; o.modifiers.clear(); o.data = me; bpy.data.meshes.remove(old)

def split_midline(o, material):
    """Cut at x = 0. Returns the left (-x) and right (+x) parts, each closed with a cut face."""
    xs = [v.co.x for v in o.data.vertices]
    if min(xs) > -0.002 or max(xs) < 0.002:
        return {('L' if np.mean(xs) < 0 else 'R'): o}
    parts = {}
    for side, keep_neg in (('L', True), ('R', False)):
        bm = bmesh.new(); bm.from_mesh(o.data)
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        res = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, 0), plane_no=(1, 0, 0), dist=1e-6,
                                     clear_inner=not keep_neg, clear_outer=keep_neg)
        cut_edges = [e for e in res['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
        nf_before = len(bm.faces)
        try:
            filled = bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=False, edges=cut_edges)
            new_faces = [f for f in filled['geom'] if isinstance(f, bmesh.types.BMFace)]
        except Exception as e:
            log('fill failed', o.name, e); new_faces = []
        me = bpy.data.meshes.new(f'{o.name}_{side}')
        me.materials.append(mat(material)); me.materials.append(mat(material + '_Cut'))
        for f in new_faces:
            f.material_index = 1
            f.normal_update()
            if f.normal.x * (1 if keep_neg else -1) < 0: f.normal_flip()
        bm.to_mesh(me); bm.free()
        for p in me.polygons: p.use_smooth = p.material_index == 0
        if len(me.polygons) < 4:
            bpy.data.meshes.remove(me); continue
        no = bpy.data.objects.new(f'{o.name}_{side}', me)
        bpy.context.scene.collection.objects.link(no)
        parts[side] = no
    bpy.data.objects.remove(o)
    return parts

def small_intestine():
    """No small intestine in the atlas: coil a tube through the lower belly (ape space)."""
    rng = np.random.default_rng(7)
    pts = []
    for i in range(140):
        t = i / 139
        a = t * math.pi * 2 * 6.5
        r = 0.075 + 0.035 * math.sin(t * 23)
        pts.append((math.cos(a) * r * 1.25 + rng.normal(0, 0.006), 0.06 + math.sin(a) * r * 0.55 + rng.normal(0, 0.006),
                    0.27 - t * 0.17 + 0.025 * math.sin(a * 0.5)))
    cu = bpy.data.curves.new('smallint', 'CURVE'); cu.dimensions = '3D'
    sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
    for p, q in zip(sp.points, pts): p.co = (*q, 1)
    cu.bevel_depth = 0.017; cu.bevel_resolution = 1
    o = bpy.data.objects.new('ORG_small_intestine', cu)
    bpy.context.scene.collection.objects.link(o)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    mo = bpy.data.objects.new('ORG_small_intestine', me)
    bpy.context.scene.collection.objects.link(mo)
    bpy.data.objects.remove(o)
    me.materials.clear(); me.materials.append(mat('SmallIntestine'))
    remesh_decimate(mo, 2200)
    return mo

if __name__ == '__main__':
    bpy.context.preferences.filepaths.use_scripts_auto_execute = False
    bpy.ops.wm.open_mainfile(filepath=SRC, load_ui=False)
    keep = []
    made = {}
    for name, (srcs, m, tris) in ORGANS.items():
        bm, found = evaluated_copy(srcs, torso_map)
        if not found: continue
        o = to_object(bm, 'ORG_' + name, m)
        made[name] = o
    # brain: cortex (all cerebral gyri/sulci patches) per hemisphere, cerebellum, brainstem
    C = {c.name: c for c in bpy.data.collections}
    def coll(name):
        out = set()
        def rec(c):
            for ob in c.objects:
                if ob.type == 'MESH' and len(ob.data.polygons) > 30 and not ob.name.endswith('.j'): out.add(ob.name)
            for ch in c.children: rec(ch)
        rec(C[name]); return sorted(out)
    cortex = [n for n in coll('Cerebrum') if not any(k in n.lower() for k in BRAIN_SKIP)]
    allb = coll('Cerebrum') + coll('Cerebellum') + coll('Brainstem')
    lo = np.min([[(bpy.data.objects[n].matrix_world @ Vector(v))[:] for v in bpy.data.objects[n].bound_box] for n in cortex], axis=(0, 1))
    hi = np.max([[(bpy.data.objects[n].matrix_world @ Vector(v))[:] for v in bpy.data.objects[n].bound_box] for n in cortex], axis=(0, 1))
    c = (lo + hi) / 2
    log('cortex', len(cortex), 'objects, bbox', lo.round(3), hi.round(3))
    bmap = lambda p: brain_map(p, (0, c[1], c[2]))
    for side, suf in (('l', '.l'), ('r', '.r')):
        bm, found = evaluated_copy([n for n in cortex if n.endswith(suf)], bmap)
        made[f'brain_{side}'] = to_object(bm, f'ORG_brain_{side}', 'Brain')
    bm, _ = evaluated_copy([n for n in coll('Cerebellum') if 'peduncle' not in n.lower()], bmap)
    made['cerebellum'] = to_object(bm, 'ORG_cerebellum', 'Brain')
    bm, _ = evaluated_copy(['Pons.l', 'Pons.r', 'Medulla oblongata.l', 'Medulla oblongata.r', 'Midbrain.l', 'Midbrain.r'], bmap)
    made['brainstem'] = to_object(bm, 'ORG_brainstem', 'Brain')
    # throw away the atlas, keep our objects
    ours = set(o.name for o in made.values())
    for ob in list(bpy.data.objects):
        if ob.name not in ours: bpy.data.objects.remove(ob)
    for me in list(bpy.data.meshes):
        if me.users == 0: bpy.data.meshes.remove(me)
    budgets = {k: v[2] for k, v in ORGANS.items()}
    budgets.update({'brain_l': 2400, 'brain_r': 2400, 'cerebellum': 800, 'brainstem': 300})
    voxels = {'brain_l': 0.0022, 'brain_r': 0.0022, 'cerebellum': 0.002, 'heart': 0.002, 'spine': 0.0018, 'brainstem': 0.002}
    for k, o in made.items():
        remesh_decimate(o, budgets[k], voxels.get(k))
    made['small_intestine'] = small_intestine()
    parts = []
    for k, o in made.items():
        m = o.data.materials[0].name.replace('MAT_Organ_', '')
        for side, p in split_midline(o, m).items():
            p.name = f'ORG_{k}_{side}'
            parts.append(p)
    total = sum(len(p.data.polygons) for p in parts)
    log('parts', len(parts), 'tris', total)
    for p in parts:
        bb = np.array([v.co[:] for v in p.data.vertices])
        depth = APE.eval(bb)
        if depth.max() > -0.004: log(f'  !! {p.name} reaches {depth.max():+.4f} m from the skin (should stay inside)')
        log(f'  {p.name:28s} {len(p.data.polygons):5d} tris  x {bb[:,0].min():+.3f}..{bb[:,0].max():+.3f}  y {bb[:,1].min():+.3f}..{bb[:,1].max():+.3f}  z {bb[:,2].min():+.3f}..{bb[:,2].max():+.3f}')
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts: p.select_set(True)
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
                              export_normals=True, export_materials='EXPORT', export_texcoords=False)
    log('wrote', OUT, os.path.getsize(OUT), 'bytes')

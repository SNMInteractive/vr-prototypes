"""Bake ambient occlusion into the ape dummy's vertex colours (Cycles AO bake to VERTEX_COLORS).

All parts are baked together in one scene, so the shading runs on across the cuts. Eyes are skipped.
Run after build_ape.py:  python tools/blender/bake_ao.py   (needs `pip install bpy`)
Follows the blender-texture-baking skill (Cycles bake, AO distance scaled to the asset), with vertex
colours as the target because the game meshes have no UVs.
"""
import os
import bpy

ASSETS = os.path.join(os.path.dirname(__file__), '..', '..', '03-ape-gore-playground', 'assets')
GLB = os.path.abspath(os.path.join(ASSETS, 'ape-dummy.glb'))
STRENGTH = 0.8      # 0 = no darkening, 1 = full AO
DISTANCE = 0.09     # m, how far occluders count (an ape is ~1 m tall)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = 128
sc.world = sc.world or bpy.data.worlds.new('World')
sc.world.light_settings.distance = DISTANCE
sc.render.bake.target = 'VERTEX_COLORS'

parts = [o for o in bpy.data.objects if o.type == 'MESH' and o.name.startswith('SM_ApeDummy_')]
for ob in parts:
    me = ob.data
    ca = me.color_attributes.new('AO', 'FLOAT_COLOR', 'POINT')
    me.color_attributes.active_color = ca
    me.attributes.default_color_name = 'AO'
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type='AO')
    data = ca.data
    for c in data:
        a = c.color[0]
        v = 1 - STRENGTH * (1 - a)
        c.color = (v, v, v, 1)
    print(ob.name, 'baked', len(data), 'min', min(c.color[0] for c in data))

bpy.ops.export_scene.gltf(filepath=GLB, export_format='GLB', export_yup=True, export_vertex_color='ACTIVE',
                          export_all_vertex_colors=False, export_materials='EXPORT', export_extras=False)
print('wrote', GLB, os.path.getsize(GLB))

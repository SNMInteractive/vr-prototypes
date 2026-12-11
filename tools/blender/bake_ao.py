"""Bake ambient occlusion into the red channel of the ape meshes' 'Col' vertex colour (Cycles AO bake to
VERTEX_COLORS). Green and blue hold the skin and mouth patches (see build_ape.assign_tone) and are kept.

All parts are baked together in one scene, so the shading runs on across the cuts and the eyes cast
their contact shadow on the face. build_ape.py and build_player.py call bake(); run on its own it
re-bakes an existing ape-dummy.glb:  python tools/blender/bake_ao.py   (needs `pip install bpy`)
Follows the blender-texture-baking skill (Cycles bake, AO distance scaled to the asset), with vertex
colours as the target because the game meshes have no UVs.
"""
import os
import bpy
import numpy as np

ASSETS = os.path.join(os.path.dirname(__file__), '..', '..', '03-ape-gore-playground', 'assets')
GLB = os.path.abspath(os.path.join(ASSETS, 'ape-dummy.glb'))
STRENGTH = 0.8      # 0 = no darkening, 1 = full AO
DISTANCE = 0.09     # m, how far occluders count (an ape is ~1 m tall)

def bake(objs, strength=STRENGTH, distance=DISTANCE, samples=int(os.environ.get('AO_SAMPLES', '96')), occluders=None):
    """occluders: the meshes that may shade objs (default: every mesh in the scene). Parts that move apart
    in the game (the player's hands and arms) are baked without each other, or they leave dark rings."""
    sc = bpy.context.scene
    hidden = []
    if occluders is not None:
        for o in sc.objects:
            if o.type == 'MESH' and o not in occluders and o not in objs and not o.hide_render:
                o.hide_render = True; hidden.append(o)
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.world = sc.world or bpy.data.worlds.new('World')
    sc.world.light_settings.distance = distance
    sc.render.bake.target = 'VERTEX_COLORS'
    for ob in objs:
        me = ob.data
        col = me.color_attributes.get('Col') or (me.color_attributes[0] if len(me.color_attributes) else None)
        domain = col.domain if col is not None else 'POINT'
        n = len(col.data) if col is not None else len(me.vertices)
        tone = np.ones(n * 4, np.float32)
        if col is not None:
            col.data.foreach_get('color', tone)
        ao = me.color_attributes.new('AO', 'FLOAT_COLOR', domain)
        me.color_attributes.active_color = ao
        bpy.ops.object.select_all(action='DESELECT')
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type='AO')
        a = np.empty(n * 4, np.float32)
        ao.data.foreach_get('color', a)
        me.color_attributes.remove(ao)
        tone = tone.reshape(-1, 4)
        tone[:, 0] = 1 - strength * (1 - a.reshape(-1, 4)[:, 0])
        if col is None:
            col = me.color_attributes.new('Col', 'FLOAT_COLOR', domain)
        col.data.foreach_set('color', tone.ravel())
        me.color_attributes.active_color = col
        me.attributes.default_color_name = 'Col'
        print('[bake_ao]', ob.name, 'baked', n, 'verts, darkest', round(float(tone[:, 0].min()), 3), flush=True)
    for o in hidden:
        o.hide_render = False

if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=GLB)
    bake([o for o in bpy.data.objects if o.type == 'MESH' and o.name.startswith('SM_ApeDummy_')])
    bpy.ops.export_scene.gltf(filepath=GLB, export_format='GLB', export_yup=True, export_vertex_color='ACTIVE',
                              export_all_vertex_colors=False, export_materials='EXPORT', export_extras=False)
    print('wrote', GLB, os.path.getsize(GLB))

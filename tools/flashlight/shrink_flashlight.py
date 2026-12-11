# Shrinks Shady's flashlight model (a Tripo export: 3.3 M vertices, 168 MB) to a light hand prop for the
# Quest browser: decimated to a few thousand triangles, textures 512 px JPEG. Made by Shady with Tripo.
#   python3 tools/flashlight/shrink_flashlight.py "<upload>.glb" 03-ape-gore-playground/assets/flashlight.glb [tris]
import sys, bpy
src, dst = sys.argv[1], sys.argv[2]
target = int(sys.argv[3]) if len(sys.argv) > 3 else 3000
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
for o in meshes:
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    # weld the split vertices first so the decimation can collapse across them
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=1e-5)
    bpy.ops.object.mode_set(mode='OBJECT')
    tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
    m = o.modifiers.new('dec', 'DECIMATE')
    m.decimate_type = 'COLLAPSE'
    m.ratio = min(1.0, target / max(1, tris))
    m.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=m.name)
    print('tris', tris, '->', sum(len(p.vertices) - 2 for p in o.data.polygons))
    bpy.ops.object.shade_smooth()
for img in bpy.data.images:
    if img.size[0] > 512:
        img.scale(512, 512)
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=85,
                          export_draco_mesh_compression_enable=False, export_apply=True)
print('done', dst)

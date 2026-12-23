# Gravetail

Turns Shady's Tripo model of the legless skull monster into `03-ape-gore-playground/assets/gravetail.glb`:
about 10k triangles, its own bones (named like Bonegrin's, plus a jaw and ten tail bones), smaller hands, and
textures cleaned of the generator's speckle, ashen skin and raw red tail.

Needs Blender (or the `bpy` module) with numpy, scipy and Pillow. Run in order:

    mkdir -p /tmp/gravetail && export WORK=/tmp/gravetail RAW="horror monster 3d model.glb"
    for s in 1_open 2_low_mesh 3_rig 4_bake 5_export; do python3 tools/gravetail/$s.py; done

1. `1_open` opens the raw model and cuts it to 300k triangles (and renders four views to look at)
2. `2_low_mesh` remeshes it and thins it out, keeping most triangles for the face and hands
3. `3_rig` places the bones and paints the weights (the skull stays rigid, the jaw opens under the teeth)
4. `4_bake` unwraps it and bakes colour, normals, roughness and shadow from the detailed model
5. `5_export` makes the final textures and writes `$WORK/gravetail.glb`

What it is in the game (size, speed, senses, price) is in `03-ape-gore-playground/baboon/monsters.js`.

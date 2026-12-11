# Blender tools for the ape gore playground

Headless Blender scripts that build the assets in `03-ape-gore-playground/assets`. No Blender install is
needed: `pip install bpy` (Blender 5.3 as a Python 3.13 module), plus `numpy scikit-image shapely`.

| Script | Makes |
|---|---|
| `build_ape.py` | `ape-dummy.glb` + `ape-dummy.json`: one seamless ape modelled as signed distance fields (`ape_sdf.py`, meshed by `mesh_sdf.py`), smoothed and decimated, then cut into ten parts (head and torso halves, upper arms, forearms, hands) with the cut faces, bones and joints written to the JSON |
| `bake_ao.py` | Bakes ambient occlusion into the dummy's vertex colours (Cycles AO bake, all parts together so it runs across the cuts). Run after `build_ape.py` |
| `build_organs.py` | `ape-organs.glb`: organs from the Z-Anatomy atlas fitted inside the ape and split down the middle. Needs `Startup.blend` from Z-Anatomy (pass its path); see `assets/LICENSE-organs.md` for the CC BY-SA credit |
| `build_player.py` | `ape-player.glb` + `ape-player.json`: the player's own ape on the same body, as separate overlapping parts: a skinned body (chest, belly, arms), skinned three-finger hands (built in WebXR grip space), and a rigid head, jaw and mouth. One armature, weights from the blender-character-rigging skill's `bind_mesh.py` (bone heat, 4 influences) |
| `render_insides.py` | A Cycles preview of the dummy cut open with its organs |

Coordinates: Blender is z-up with the ape facing +y; the glTF files are y-up with the ape facing -z. The game
turns the model half a circle so dummies face +z like the rest of the scene.

The ape is an original design for this game.

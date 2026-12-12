# Blender tools for the ape gore playground

Headless Blender scripts that build the assets in `03-ape-gore-playground/assets`. No Blender install is
needed: `pip install bpy` (Blender 5.3 as a Python 3.13 module), plus `numpy scikit-image shapely`.

| Script | Makes |
|---|---|
| `build_ape.py` | `ape-dummy.glb` + `ape-dummy.json`: one seamless cartoon ape modelled as signed distance fields (`ape_sdf.py`, meshed by `mesh_sdf.py`), smoothed and decimated, then cut into ten parts (head and torso halves, upper arms, forearms, hands) with the cut faces, bones and joints written to the JSON. The dummy's arms are straight from the front (36 degrees out, clear of the belly) with a small forward bend at the elbow; the meshing box is wide enough for the fists (a fist poking out of it comes out open). In the game the parts are a ragdoll and each part's skin is blended with the next part's near a joint, so the cut must stay a clean plane Eyes are separate spheres with their pole looking forward, so the iris and pupil edges follow the rings |
| `bake_ao.py` | Bakes ambient occlusion into the red channel of the vertex colour (Cycles AO bake, all parts together so it runs across the cuts). `build_ape.py` and `build_player.py` call it; set `NO_AO=1` to skip it while iterating |
| `render_preview.py` | Cycles front and three-quarter renders of `ape-dummy.glb` or `ape-player.glb` with the cartoon colours, for checking a change to the shape |
| `build_organs.py` | `ape-organs.glb`: organs from the Z-Anatomy atlas fitted inside the ape and split down the middle. Needs `Startup.blend` from Z-Anatomy (pass its path); see `assets/LICENSE-organs.md` for the CC BY-SA credit |
| `build_player.py` | `ape-player.glb` + `ape-player.json`: the player's own ape on the same body, as separate overlapping parts: a skinned body (chest, belly, arms), skinned three-finger hands (built in WebXR grip space), and a rigid head, jaw and mouth. One armature, weights from the blender-character-rigging skill's `bind_mesh.py` (bone heat, 4 influences). The body is voxel-remeshed (`BODY_VOXEL`, default 0.016 m) for even quads, so the arms bend and twist without creases; the forearm's end inside the hand's furry wrist moves with the hand, the next 4 cm blend from the hand to a twist bone (`ftwist_L/R`: on the forearm's line, turned by the hand's roll, never bent), and the next 10 cm from the twist bone to the forearm bone. So a bent wrist bends only at the wrist and the forearm stays straight while it twists |
| `build_player_shady.py` | `ape-player.glb` + `.json` from Shady's own player model (made with Tripo): `python3 -I tools/blender/build_player_shady.py "<his model>.glb"`. Turns and scales it to our ape's size, poses its arms out with its own skeleton, recolours it our way (patches as signed distances in the vertex colour), puts our eyes, three-finger hands and tuft on, and rigs it with the same bones as `build_player.py`. The mouth opens in the head's own skin: a slit along the back of his smile, a dark pocket inside joined to the lips, top teeth, and a `_jaw` weight per vertex that the game moves down and forward (no separate jaw). The .json's `head` has the mouth and neck sizes and the tongue's path |
| `render_insides.py` | A Cycles preview of the dummy cut open with its organs |

Colour: the body is one material. The vertex colour carries (ambient occlusion, skin, mouth): skin and
mouth are signed distances to the colour patches (face mask, ear insides, belly, palms and fingers; the
dark mouth), mapped so 0.5 is the patch edge (skin over 0.15 m, wide enough to stay linear across big triangles, so the
edges come out smooth). The game's `toneMat` draws fur, skin and mouth from them with crisp, antialiased
edges whatever the triangles, adds a soft sheen at the fur's edges, and takes the coat colour per ape.

Coordinates: Blender is z-up with the ape facing +y; the glTF files are y-up with the ape facing -z. The game
turns the model half a circle so dummies face +z like the rest of the scene.

The ape is an original cartoon design for this game (big round head, big wide-open eyes, heart-shaped face,
cup ears, a three-spike tuft, three-finger hands); keep it its own look rather than any other game's character.

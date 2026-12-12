# Organ models: attribution and license

`ape-organs.glb` (heart, lungs, liver, gall bladder, stomach, spleen, pancreas, kidneys, duodenum, colon,
bladder, trachea, spine, sternum, ribs and costal cartilage, brain, cerebellum and brainstem) is derived from
the Z-Anatomy atlas (`Startup.blend`), which is itself derived from BodyParts3D:

- "BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan"
- "Z-Anatomy - The open source atlas of anatomy - CC-BY-SA 4.0"

Changes made for this game (see `tools/blender/build_organs.py`): the organs were scaled and moved to fit
inside the ape dummy, remeshed and decimated for the Quest, split down the middle with closed cut faces,
and given new materials. The small intestine is a procedural tube, not from the atlas. Since Dec 12 they are
also warped to fit inside the dummy made from Shady's model (`tools/blender/build_dummy_shady.py`).

As the source licenses require, `ape-organs.glb` is distributed under the same license:
Creative Commons Attribution-ShareAlike 4.0 International (https://creativecommons.org/licenses/by-sa/4.0/),
with the BodyParts3D part under CC BY-SA 2.1 Japan (https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en).

The ape body (`ape-dummy.glb`, `ape-dummy.json`) is Shady's own model (made with Tripo), restyled and cut up
by code in `tools/blender`, and is not derived from Z-Anatomy.

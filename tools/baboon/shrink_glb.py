# Shrinks Shady's baboon model (a Tripo export with 4K textures) for the Quest browser:
#   python3 tools/baboon/shrink_glb.py <upload>.glb 03-ape-gore-playground/assets/baboon.glb
# Keeps the mesh and its 46-joint skin as they are; only the textures and material change (see below).
import json, struct, io, sys
from PIL import Image
src, dst = sys.argv[1], sys.argv[2]
b = open(src, 'rb').read()
cl = struct.unpack('<I', b[12:16])[0]
j = json.loads(b[20:20 + cl])
bin_off = 20 + cl
bl = struct.unpack('<I', b[bin_off:bin_off + 4])[0]
binc = b[bin_off + 8: bin_off + 8 + bl]
def view(i):
    v = j['bufferViews'][i]; o = v.get('byteOffset', 0); return binc[o:o + v['byteLength']]
# new textures: base colour 2048 JPEG, normal 1024 JPEG; roughness/metal map dropped (flat values in the game)
imgs = {}
for k, im in enumerate(j['images']):
    pil = Image.open(io.BytesIO(view(im['bufferView'])))
    imgs[k] = pil
out_imgs = []
def jpg(pil, size, q):
    buf = io.BytesIO(); pil.convert('RGB').resize((size, size), Image.LANCZOS).save(buf, 'JPEG', quality=q, optimize=True); return buf.getvalue()
base = jpg(imgs[0], 2048, 85)
normal = jpg(imgs[2], 1024, 90)
mat = j['materials'][0]
mat['pbrMetallicRoughness'] = {'baseColorTexture': {'index': 0}, 'metallicFactor': 0.0, 'roughnessFactor': 0.55}
mat['normalTexture'] = {'index': 1}
mat.pop('extensions', None)
mat['name'] = 'MAT_Baboon'
j['extensionsUsed'] = [e for e in j.get('extensionsUsed', []) if e != 'KHR_materials_volume']
if not j['extensionsUsed']: j.pop('extensionsUsed')
j['textures'] = [{'source': 0, 'sampler': 0}, {'source': 1, 'sampler': 0}]
# rebuild the binary chunk: geometry views as they were, then the two images
new_bin = bytearray(); new_views = []
img_views = {im['bufferView'] for im in j['images']}
remap = {}
for i, v in enumerate(j['bufferViews']):
    if i in img_views: continue
    while len(new_bin) % 4: new_bin.append(0)
    nv = dict(v); nv['byteOffset'] = len(new_bin); new_bin += view(i); remap[i] = len(new_views); new_views.append(nv)
images = []
for name, data in [('baboon_basecolor', base), ('baboon_normal', normal)]:
    while len(new_bin) % 4: new_bin.append(0)
    new_views.append({'buffer': 0, 'byteOffset': len(new_bin), 'byteLength': len(data)}); new_bin += data
    images.append({'name': name, 'mimeType': 'image/jpeg', 'bufferView': len(new_views) - 1})
for a in j['accessors']:
    if 'bufferView' in a: a['bufferView'] = remap[a['bufferView']]
j['bufferViews'] = new_views; j['images'] = images
j['buffers'] = [{'byteLength': len(new_bin)}]
j['asset'] = {'version': '2.0', 'generator': 'Tripo; textures shrunk for Quest (tools/baboon/shrink_glb.py)'}
j['meshes'][0]['name'] = 'SM_Baboon'
js = json.dumps(j, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
while len(new_bin) % 4: new_bin.append(0)
total = 12 + 8 + len(js) + 8 + len(new_bin)
with open(dst, 'wb') as f:
    f.write(struct.pack('<4sII', b'glTF', 2, total))
    f.write(struct.pack('<I4s', len(js), b'JSON')); f.write(js)
    f.write(struct.pack('<I4s', len(new_bin), b'BIN\x00')); f.write(new_bin)
print('wrote', dst, total, 'bytes; base', len(base), 'normal', len(normal))

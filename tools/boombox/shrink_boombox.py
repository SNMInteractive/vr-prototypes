# Makes Shady's boombox model (a Tripo export, made by Shady with Tripo: 1.6 k triangles, three 2048 px
# maps, 2.4 MB) lighter for the Quest browser. The mesh is already low-poly and is kept as it is; the
# colour and normal maps go to SIZE px JPEG, the roughness/metal map is dropped (the lobby draws it with
# flat Lambert shading like the rest of the room), and the node and mesh are named Boombox.
#   python3 -I tools/boombox/shrink_boombox.py "<upload>.glb" 03-ape-gore-playground/assets/boombox.glb [size]
# Needs Pillow only (no Blender).
import io, json, struct, sys
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
SIZE = int(sys.argv[3]) if len(sys.argv) > 3 else 1024

data = open(src, 'rb').read()
jlen = struct.unpack('<I', data[12:16])[0]
gl = json.loads(data[20:20 + jlen])
bin0 = 20 + jlen + 8
blen = struct.unpack('<I', data[20 + jlen:24 + jlen])[0]
binc = data[bin0:bin0 + blen]

def view_bytes(i):
    v = gl['bufferViews'][i]
    o = v.get('byteOffset', 0)
    return binc[o:o + v['byteLength']]

mat = gl['materials'][0]
pbr = mat['pbrMetallicRoughness']
keep = {'base': pbr['baseColorTexture']['index'], 'normal': mat['normalTexture']['index']}
pbr.pop('metallicRoughnessTexture', None)
pbr['metallicFactor'] = 0.0
pbr['roughnessFactor'] = 0.75
mat['doubleSided'] = False
mat['name'] = 'Boombox'

# new binary: the mesh's own views first (as they are), then the two shrunk images
out, views = bytearray(), []
def add(b, extra=None):
    while len(out) % 4: out.append(0)
    v = {'buffer': 0, 'byteOffset': len(out), 'byteLength': len(b)}
    if extra: v.update(extra)
    out.extend(b)
    views.append(v)
    return len(views) - 1

image_views = {im['bufferView'] for im in gl['images']}
remap = {}
for i, v in enumerate(gl['bufferViews']):
    if i in image_views: continue
    remap[i] = add(view_bytes(i), {k: v[k] for k in ('byteStride', 'target') if k in v})
for a in gl['accessors']: a['bufferView'] = remap[a['bufferView']]

images, textures = [], []
for key in ('base', 'normal'):
    t = gl['textures'][keep[key]]
    im = Image.open(io.BytesIO(view_bytes(gl['images'][t['source']]['bufferView']))).convert('RGB')
    im = im.resize((SIZE, SIZE), Image.LANCZOS)
    b = io.BytesIO(); im.save(b, 'JPEG', quality=86 if key == 'base' else 92, optimize=True)
    images.append({'bufferView': add(b.getvalue()), 'mimeType': 'image/jpeg', 'name': 'Boombox_' + key})
    textures.append({'sampler': t.get('sampler', 0), 'source': len(images) - 1})
pbr['baseColorTexture'] = {'index': 0}
mat['normalTexture'] = {'index': 1}
gl['images'], gl['textures'], gl['bufferViews'] = images, textures, views
gl['buffers'] = [{'byteLength': len(out)}]
gl['nodes'][0]['name'] = 'Boombox'
gl['meshes'][0]['name'] = 'Boombox'
gl['asset'] = {'version': '2.0', 'generator': 'tools/boombox/shrink_boombox.py (model by Shady, made with Tripo)'}

while len(out) % 4: out.append(0)
js = json.dumps(gl, separators=(',', ':')).encode()
js += b' ' * (-len(js) % 4)
glb = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(out)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(out), 0x004E4942) + bytes(out)
open(dst, 'wb').write(glb)
print(dst, len(glb), 'bytes')

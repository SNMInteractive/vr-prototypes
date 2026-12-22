"""The flesh textures of 03-ape-gore-playground: six tiles of 16 cm, drawn here and shipped as pictures.

    python3 tools/gore/make_textures.py            writes assets/gore/meat.webp and meat-n.webp

  0 muscle cut across: bundles of fibres in pale sheaths, marbled with fat, a few vessels
  1 muscle torn along: long wet strands with dark gaps between them, the odd white tendon
  2 fat: yellow lobes with fine blood vessels
  3 bone, the outside: ivory, fine lengthwise grain and pores
  4 bone, the inside: a sponge of struts with dark marrow in the holes
  5 gut and other smooth skins inside a body: pink, with a tree of vessels

meat.webp holds the six colours below each other. meat-n.webp is grey: for each tile, side by side, the normal's x, its
y and the height (a grey picture keeps every pixel of them, a coloured one halves the colours). look at
gore/meat.js for how they are read. Everything wraps round: the noise is made in frequency space, the cells and
vessels are measured on a torus.
"""
import os, sys
import numpy as np
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.ndimage import gaussian_filter
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', '03-ape-gore-playground', 'assets', 'gore')
SS = 2                      # drawn this much bigger, then made smaller
OUTN = 768; N, MM = OUTN * SS, 160.0          # pixels and millimetres to a tile
PX = N / MM                 # pixels to a millimetre
R = np.random.default_rng(7)
yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / PX   # mm

def noise(lo, hi, aspect=1.0, beta=1.0):
    """tileable noise, mean 0, about -1..1, with features between lo and hi mm; aspect > 1: stretched along x"""
    f = np.fft.fft2(R.standard_normal((N, N)))
    fy, fx = np.meshgrid(np.fft.fftfreq(N, 1 / PX), np.fft.fftfreq(N, 1 / PX), indexing='ij')
    k = np.hypot(fx * aspect, fy) + 1e-9
    f *= np.exp(-(k * lo) ** 2 * 0.8) * (1 - np.exp(-(k * hi) ** 2 * 3)) / k ** beta
    a = np.fft.ifft2(f).real
    return (a / (a.std() * 2.2)).astype(np.float32)

def cells(size, stretch=1.0, warp=None, jitter=0.95):
    """cells about `size` mm across (stretch times as long along x): distance to the edge (mm), a random number per cell"""
    ny = max(3, round(MM / size)); nx = max(2, round(MM / size / stretch))
    gx, gy = np.meshgrid(np.arange(nx), np.arange(ny))
    off = (np.arange(ny)[:, None] % 2) * 0.5
    p = np.stack([(gx + off + 0.5 + (R.random(gx.shape) - 0.5) * jitter) / nx, (gy + 0.5 + (R.random(gx.shape) - 0.5) * jitter) / ny], -1).reshape(-1, 2) % 1.0
    box = np.array([MM / stretch, MM])
    x, y = (xx, yy) if warp is None else (xx + warp[0], yy + warp[1])
    q = np.stack([(x / stretch) % box[0], y % box[1]], -1).reshape(-1, 2)
    pts = p * box
    d, i = cKDTree(np.minimum(pts, box - 1e-6), boxsize=box).query(np.minimum(q, box - 1e-6), k=2, workers=-1)
    a, b = pts[i[:, 0]], pts[i[:, 1]]
    ab = np.abs(a - b); ab = np.minimum(ab, box - ab)
    e = (d[:, 1] ** 2 - d[:, 0] ** 2) / (2 * np.hypot(ab[:, 0], ab[:, 1]) + 1e-6)   # true distance to the border between the two
    return e.reshape(N, N).astype(np.float32), R.random(len(pts)).astype(np.float32)[i[:, 0]].reshape(N, N)

def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, k): return a + (b - a) * k[..., None]
def rgb(*c): return np.array(c, np.float32) / 255
def col(c): return np.broadcast_to(rgb(*c), (N, N, 3)).copy()

def vessels(roots, ends, wmax, rough=1.4, grid=192, power=0.42):
    """a tree of vessels on the torus: the shortest ways from many ends to the roots over rough ground run together
    into thicker and thicker ones. Returns (how much inside a vessel 0..1, its size 0..1)"""
    g = grid; w = np.exp(rough * gaussian_filter(R.standard_normal((g, g)), 1.6, mode='wrap') * 5.0)
    idx = np.arange(g * g).reshape(g, g); I, J, W = [], [], []
    for dy, dx in ((0, 1), (1, 0), (1, 1), (1, -1), (1, 2), (2, 1), (1, -2), (2, -1)):
        b = np.roll(idx, (-dy, -dx), (0, 1)); c = (w + np.roll(w, (-dy, -dx), (0, 1))) / 2 * np.hypot(dx, dy)
        I.append(idx.ravel()); J.append(b.ravel()); W.append(c.ravel())
    G = coo_matrix((np.concatenate(W), (np.concatenate(I), np.concatenate(J))), shape=(g * g, g * g)).tocsr()
    rt = R.integers(0, g * g, roots)
    d, pred, _ = dijkstra(G, directed=False, indices=rt, return_predecessors=True, min_only=True)
    flow = np.zeros(g * g)
    order = np.argsort(-d); flow[R.integers(0, g * g, ends)] += 1
    for v in order:
        if pred[v] >= 0: flow[pred[v]] += flow[v]
    S = 1; im = Image.new('L', (N * S, N * S), 0); sz = Image.new('L', (N * S, N * S), 0); D, Z = ImageDraw.Draw(im), ImageDraw.Draw(sz)
    pos = np.stack(np.unravel_index(np.arange(g * g), (g, g)), -1)[:, ::-1] + R.normal(0, 0.28, (g * g, 2))
    use = np.nonzero((flow > 0) & (pred >= 0))[0]; k = N * S / g
    for _ in range(14):   # smooth bends: each point moves to between its neighbours up and down the tree
        e = pos[use] - pos[pred[use]]; e -= g * np.round(e / g)
        s = np.zeros((g * g, 2)); n = np.zeros(g * g)
        np.add.at(s, use, -e * 1.0); np.add.at(n, use, 1)
        f = flow[use] / np.maximum(flow[pred[use]], 1); np.add.at(s, pred[use], e * f[:, None]); np.add.at(n, pred[use], f)
        pos += 0.45 * s / np.maximum(n, 1)[:, None] * (n > 1.05)[:, None]
    for v in use[np.argsort(flow[use])]:
        a, b = pos[v], pos[pred[v]]; e = b - a; e = e - g * np.round(e / g)
        r = wmax * (flow[v] / ends * roots) ** power; r = min(r, wmax) * PX * S / 2
        for ox in (-g, 0, g):
            for oy in (-g, 0, g):
                x, y = (a[0] + ox) * k, (a[1] + oy) * k
                if -40 < x < N * S + 40 and -40 < y < N * S + 40:
                    x2, y2 = x + e[0] * k, y + e[1] * k; t = int(min(255, 60 + 195 * r / (wmax * PX * S / 2)))
                    for dr, val in ((D, 255), (Z, t)):
                        dr.line((x, y, x2, y2), fill=val, width=max(1, round(2 * r))); dr.ellipse((x - r, y - r, x + r, y + r), fill=val)
    small = lambda i: np.asarray(i.resize((N, N), Image.BOX), np.float32) / 255
    return small(im), small(sz)

layers = []
def add(name, colour, height, amount):
    """height in mm; amount: how strongly it bumps"""
    small = lambda a: a.reshape(OUTN, SS, OUTN, SS, *a.shape[2:]).mean((1, 3))
    h = small(height.astype(np.float32)); colour = small(np.clip(colour, 0, 1) ** 2.2) ** (1 / 2.2); px = PX / SS
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * px / 2 * amount; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * px / 2 * amount
    l = np.sqrt(dx * dx + dy * dy + 1)
    lo, hi = np.percentile(h, (0.5, 99.5))
    layers.append((name, np.clip(colour, 0, 1), -dx / l, dy / l, np.clip((h - lo) / (hi - lo), 0, 1)))
    print(name, 'height', round(float(lo), 2), round(float(hi), 2), 'slope', round(float(np.hypot(dx, dy).mean()), 2), flush=True)

fine = noise(0.18, 0.8)
def muscle_across():
    warp = (noise(9, 40) * 3.4 + noise(1.6, 6) * 0.5, noise(9, 40) * 3.4 + noise(1.6, 6) * 0.5)
    b, big = cells(15, 1.5, warp); s, small = cells(4.2, 1.35, (warp[0] * 1.05 + noise(1.2, 4) * 0.3, warp[1] * 1.05 + noise(1.2, 4) * 0.3)); t, tiny = cells(1.15, 1, warp)
    region = noise(16, 80); ragged = noise(0.6, 2.6)
    c = mix(col((112, 18, 20)), rgb(172, 46, 40), np.clip(0.42 + 0.5 * (big - 0.5) + 0.45 * (small - 0.5) + 0.26 * region, 0, 1))
    c = mix(c, rgb(206, 88, 74), step(0.5, 1.0, tiny) * 0.26)                    # paler fibres
    c = mix(c, rgb(66, 6, 10), (1 - step(0.0, 0.25, t)) * 0.34)                  # between the fibres
    c = mix(c, rgb(84, 10, 14), step(0.2, 1.3, noise(5, 22)) * 0.42)              # bruised, bloodier places
    thin = 1 - step(0.02, 0.24 + 0.12 * ragged, s)                                 # the sheath of a small bundle
    c = mix(c, rgb(170, 84, 74), thin * 0.5 * step(-0.3, 0.8, noise(4, 18)))
    wide = np.clip(0.12 + 0.55 * noise(8, 44) + 0.14 * ragged, 0.03, 1.5)           # that of a big one, here and there thick with fat
    sheath = 1 - step(wide, wide + 0.4, b)
    c = mix(c, rgb(206, 146, 126), sheath * 0.78)
    fat = step(0.5, 0.8, wide) * sheath
    c = mix(c, rgb(238, 208, 160), fat)
    h = 1.7 * step(0, 4.6, b) + 0.5 * step(0, 1.25, s) + 0.08 * step(0, 0.35, t) + 0.35 * region
    h = h * (1 - 0.55 * sheath) + 0.9 * fat * step(0, 0.5, sheath)
    for _ in range(9):   # small vessels cut through: a pale wall round a dark hole
        x, y, r = R.random() * MM, R.random() * MM, R.uniform(0.7, 1.7)
        dx = (xx - x + MM / 2) % MM - MM / 2; dy = (yy - y + MM / 2) % MM - MM / 2; d = np.hypot(dx, dy * R.uniform(0.6, 1.5)) + 0.16 * ragged
        wall = step(r * 1.9, r * 1.45, d); hole = step(r * 1.05, r * 0.7, d)
        c = mix(c, rgb(204, 142, 128), wall * 0.85); c = mix(c, rgb(38, 3, 7), hole); h = h * (1 - wall) + wall * 1.9 - hole * 1.8
    c = c * (0.94 + 0.1 * fine[..., None])
    add('muscle across', c, h, 0.95)

def muscle_along():
    wave = noise(24, 90, 1.6) * 7.0 + noise(9, 30, 2.6) * 1.3
    b, big = cells(6.0, 9, (noise(20, 60) * 8, wave)); s, small = cells(1.9, 16, (noise(16, 50) * 8, wave + noise(4, 12, 5) * 0.35)); t, tiny = cells(0.62, 30, (noise(16, 50) * 8, wave + noise(2, 6, 8) * 0.18))
    region = noise(14, 70)
    c = mix(col((106, 16, 18)), rgb(176, 48, 42), np.clip(0.42 + 0.5 * (big - 0.5) + 0.6 * (small - 0.5) + 0.22 * region, 0, 1))
    c = mix(c, rgb(210, 98, 82), step(0.6, 1, tiny) * 0.34)
    gap = 1 - step(0.05, 0.6 + 0.6 * noise(5, 22, 3), b)
    c = mix(c, rgb(34, 2, 6), gap * 0.86)
    c = mix(c, rgb(62, 6, 10), (1 - step(0, 0.32, s)) * 0.55)
    ten = step(0.955, 0.965, small) * step(0.1, 0.5, s) * (1 - gap)                # a few threads are tendon
    c = mix(c, rgb(230, 200, 176), ten * 0.8)
    web = step(0.6, 1.2, noise(1.4, 8, 0.45)) * step(0.1, 0.6, gap)                 # threads of tissue across the gaps
    c = mix(c, rgb(190, 116, 102), web * 0.55)
    h = 2.3 * np.sqrt(np.clip(b / 2.6, 0, 1)) + 0.75 * np.sqrt(np.clip(s / 0.9, 0, 1)) + 0.1 * step(0, 0.25, t) + 0.4 * region + 0.4 * web
    h = gaussian_filter(h, 0.7 * SS, mode='wrap')
    add('muscle along', c * (0.95 + 0.08 * fine[..., None]), h, 0.7)

def fat():
    warp = (noise(6, 26) * 1.6 + noise(1.5, 5) * 0.25, noise(6, 26) * 1.6 + noise(1.5, 5) * 0.25)
    b, big = cells(7.5, 1.15, warp); s, small = cells(3.3, 1.05, warp); t, tiny = cells(1.5, 1, warp)
    dome = lambda d, r: np.sqrt(np.clip(1 - (1 - np.clip(d / r, 0, 1)) ** 2, 0, 1))
    region = noise(12, 60); D = 0.45 * dome(b, 3.0) + 0.38 * dome(s, 1.5) + 0.17 * dome(t, 0.7)
    c = mix(col((206, 118, 78)), rgb(244, 208, 142), step(0.12, 0.8, D))
    c = mix(c, rgb(252, 230, 184), step(0.75, 1.0, D) * (0.35 + 0.4 * small))
    c = mix(c, rgb(222, 158, 96), np.clip(0.3 + 0.4 * (big - 0.5) + 0.35 * region, 0, 0.6))
    v, z = vessels(6, 420, 0.8)
    c = mix(c, rgb(156, 28, 30), v * 0.75)
    c = mix(c, rgb(170, 40, 38), step(0.35, 1.4, noise(7, 40)) * 0.55)              # blood soaked in
    h = gaussian_filter(1.6 * dome(b, 3.0) + 0.95 * dome(s, 1.5) + 0.25 * dome(t, 0.7) + 0.4 * region + 0.3 * v, 1.0 * SS, mode='wrap')
    add('fat', c, h, 0.7)

def bone_outside():
    grain = noise(0.35, 2.2, 14); long = noise(1.6, 12, 9); region = noise(10, 60)
    c = mix(col((206, 184, 146)), rgb(242, 230, 204), np.clip(0.6 + 0.3 * long + 0.28 * grain + 0.25 * region, 0, 1))
    pores = step(0.85, 1.25, noise(0.3, 1.4, 3.5)); c = mix(c, rgb(122, 72, 50), pores * 0.65)
    c = mix(c, rgb(190, 110, 84), step(0.5, 1.5, noise(5, 30, 2)) * 0.32)
    h = 0.16 * grain + 0.3 * long + 0.3 * region - 0.35 * pores
    add('bone outside', c, h, 0.9)

def bone_inside():
    warp = (noise(1.5, 7) * 0.7, noise(1.5, 7) * 0.7)
    b, big = cells(2.5, 1.15, warp); s, small = cells(1.15, 1, warp)
    strut = np.clip(0.36 + 0.14 * noise(4, 20), 0.18, 0.7)
    hole = step(strut, strut + 0.3, b); little = step(0.2, 0.42, s) * step(0.35, 0.6, small) * (1 - hole)
    bone = mix(col((222, 196, 160)), rgb(240, 222, 192), 0.5 + 0.5 * noise(1, 8))
    marrow = mix(col((94, 12, 14)), rgb(150, 40, 34), np.clip(0.4 + 0.6 * (big - 0.5) + 0.3 * noise(0.8, 4), 0, 1))
    c = mix(bone, rgb(168, 84, 66), step(-0.2, 1.2, noise(3, 16)) * 0.35); c = mix(c, marrow, np.maximum(hole, little * 0.85) * 0.94)
    h = 1.0 * (1 - hole) - 0.35 * little + 0.25 * hole * step(0, 1, noise(0.7, 3)) + 0.1 * noise(5, 30)
    add('bone inside', c, h, 0.9)

def gut():
    v, z = vessels(3, 520, 1.5, 1.2); v2, _ = vessels(9, 1400, 0.42, 1.0)
    region = noise(12, 60); lump = noise(5, 22); ring = noise(0.7, 5, 0.12)          # muscle rings run round it (y)
    c = mix(col((206, 128, 112)), rgb(236, 178, 156), np.clip(0.52 + 0.3 * region + 0.2 * lump + 0.12 * ring, 0, 1))
    c = mix(c, rgb(186, 82, 78), step(0.25, 1.3, noise(4, 24)) * 0.42)
    c = mix(c, rgb(176, 46, 50), np.clip(v2, 0, 1) * 0.62)
    c = mix(c, mix(col((168, 30, 40)), rgb(92, 22, 52), step(0.35, 0.8, z)), np.clip(v, 0, 1) * 0.86)
    c = mix(c, rgb(240, 208, 172), step(1.0, 1.5, noise(3, 13)) * 0.55)              # specks of fat
    h = 0.6 * lump + 0.1 * ring + 0.8 * gaussian_filter(np.sqrt(z), 2.2 * SS, mode='wrap') + 0.14 * gaussian_filter(v2, SS, mode='wrap')
    add('gut', c, h, 0.8)

for f in (muscle_across, muscle_along, fat, bone_outside, bone_inside, gut): f()
os.makedirs(OUT, exist_ok=True)
C = np.concatenate([l[1] for l in layers]); B = np.concatenate([np.concatenate([l[2] * 0.5 + 0.5, l[3] * 0.5 + 0.5, l[4]], 1) for l in layers])
to8 = lambda a: np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8)
Image.fromarray(to8(C)).save(os.path.join(OUT, 'meat.webp'), quality=80, method=6)
Image.fromarray(to8(B)).save(os.path.join(OUT, 'meat-n.webp'), quality=58, method=6)
for f in ('meat.webp', 'meat-n.webp'): print(f, os.path.getsize(os.path.join(OUT, f)) // 1024, 'KB')
if len(sys.argv) > 1:   # a look at them, lit from the upper left
    L = np.array([-0.5, 0.6, 0.62]); L /= np.linalg.norm(L); out = []
    for n, c, x, y, h in layers:
        z = np.sqrt(np.clip(1 - x * x - y * y, 0, 1)); d = np.clip(x * L[0] + y * L[1] + z * L[2], 0, 1); H = L + [0, 0, 1]; H /= np.linalg.norm(H)
        s = np.clip(x * H[0] + y * H[1] + z * H[2], 0, 1) ** 60
        out.append(to8(np.clip(c ** 2.2 * (0.25 + 1.2 * d[..., None]) + 0.35 * s[..., None], 0, 1) ** (1 / 2.2)))
    Image.fromarray(np.concatenate([np.concatenate(out[:3], 1), np.concatenate(out[3:], 1)])).save(sys.argv[1], quality=88)

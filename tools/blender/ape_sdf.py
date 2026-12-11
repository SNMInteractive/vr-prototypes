"""Signed-distance description of the original ape (legless, long arms, three-finger hands).

Blender coordinates: metres, +Z up, the ape faces +Y, its own left is -X, the base sits on z = 0.
The body is one smooth union of rounded primitives, so the mesh comes out as a single seamless skin.
Each primitive carries a material tag; a vertex takes the tag of the closest primitive surface.
"""
import numpy as np

def _len(v):
    return np.sqrt(np.sum(v * v, axis=-1))

def sd_ellipsoid(p, c, r):
    q = (p - c) / r
    k0 = _len(q)
    k1 = _len((p - c) / (r * r))
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)

def sd_round_cone(p, a, b, r1, r2):
    # capsule from a (radius r1) to b (radius r2), after Inigo Quilez
    a = np.asarray(a, float); b = np.asarray(b, float)
    ba = b - a
    l2 = ba @ ba
    rr = r1 - r2
    a2 = l2 - rr * rr
    il2 = 1.0 / l2
    pa = p - a
    y = pa @ ba
    z = y - l2
    xv = pa * l2 - y[..., None] * ba
    x2 = np.sum(xv * xv, axis=-1)
    y2 = y * y * l2
    z2 = z * z * l2
    k = np.sign(rr) * rr * rr * x2
    out = np.empty(y.shape)
    m1 = np.sign(z) * a2 * z2 > k
    m2 = (~m1) & (np.sign(y) * a2 * y2 < k)
    m3 = ~(m1 | m2)
    out[m1] = np.sqrt(x2[m1] + z2[m1]) * il2 - r2
    out[m2] = np.sqrt(x2[m2] + y2[m2]) * il2 - r1
    out[m3] = (np.sqrt(x2[m3] * a2 * il2) + y[m3] * rr) * il2 - r1
    return out

def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b + (a - b) * h - k * h * (1.0 - h)

def smax(a, b, k):
    return -smin(-a, -b, k)

def rot_frame(x, y, z):
    return np.array([x, y, z], float).T   # columns are the frame axes in world space

class Ape:
    """kind: 'dummy' (fists, arms hanging to the floor) or 'player' (open hands, arms out, shorter torso)."""

    def __init__(self, kind='dummy'):
        self.kind = kind
        self.prims = []      # (name, tag, fn, blend)
        self.cuts = []       # subtractive: (name, tag, fn, blend)
        self.bones = {}      # name -> (head, tail, parent)
        self.points = {}
        t = 0.84 if kind == 'player' else 1.0    # torso height scale
        self.t = t
        Z = lambda z: z * t
        E = lambda name, tag, c, r, k=0.05: self.add(name, tag, lambda p, c=np.array(c, float), r=np.array(r, float): sd_ellipsoid(p, c, r), k)
        C = lambda name, tag, a, b, r1, r2, k=0.03: self.add(name, tag, lambda p, a=a, b=b: sd_round_cone(p, a, b, r1, r2), k)
        # ---- trunk: hips, pot belly, barrel chest, heavy shoulders, short thick neck
        E('hips', 'fur', (0, -0.01, Z(0.13)), (0.2, 0.17, Z(0.14)), 0.06)
        E('belly', 'fur', (0, 0.025, Z(0.3)), (0.215, 0.185, Z(0.2)), 0.08)
        E('chest', 'fur', (0, 0.0, Z(0.5)), (0.235, 0.17, Z(0.18)), 0.08)
        E('traps', 'fur', (0, -0.045, Z(0.58)), (0.2, 0.12, 0.085), 0.06)
        sh = Z(0.6)
        for s in (-1, 1):
            E(f'delt{s}', 'fur', (s * 0.21, 0.0, sh), (0.095, 0.095, 0.09), 0.06)
            E(f'pec{s}', 'fur', (s * 0.1, 0.11, Z(0.53)), (0.11, 0.07, 0.09), 0.06)
        C('neck', 'fur', (0, -0.01, sh), (0, 0.01, sh + 0.16), 0.085, 0.075, 0.04)
        E('bellypatch', 'skin', (0, 0.13, Z(0.32)), (0.13, 0.07, Z(0.15)), 0.04)
        # ---- head: domed cranium, heavy brow, heart-shaped face mask, round muzzle, chin
        hz = sh + 0.27
        self.head_center = np.array([0, 0.0, hz])
        H = lambda x, y, z: (x, y, hz + z)
        E('cranium', 'fur', H(0, -0.03, 0.02), (0.12, 0.125, 0.12), 0.05)
        E('crest', 'fur', H(0, -0.05, 0.085), (0.07, 0.095, 0.065), 0.05)
        E('brow', 'furDark', H(0, 0.072, 0.042), (0.102, 0.048, 0.03), 0.04)
        for s in (-1, 1):
            E(f'cheek{s}', 'skin', H(s * 0.058, 0.06, -0.045), (0.055, 0.06, 0.052), 0.03)
            E(f'ear{s}', 'fur', H(s * 0.122, -0.025, 0.0), (0.022, 0.046, 0.054), 0.02)
        E('muzzle', 'skin', H(0, 0.118, -0.07), (0.08, 0.088, 0.052), 0.03)
        E('jaw', 'skin', H(0, 0.098, -0.118), (0.064, 0.078, 0.034), 0.025)
        # carved: eye sockets under the brow, nostrils on top of the muzzle, inner ears, mouth slit
        for s in (-1, 1):
            self.sub(f'socket{s}', 'skin', lambda p, c=np.array(H(s * 0.043, 0.09, 0.006)): sd_ellipsoid(p, c, np.array([0.027, 0.026, 0.024])), 0.008)
            self.sub(f'nostril{s}', 'mouth', lambda p, c=np.array(H(s * 0.019, 0.2, -0.045)): sd_ellipsoid(p, c, np.array([0.008, 0.012, 0.007])), 0.004)
            self.sub(f'innerear{s}', 'skin', lambda p, c=np.array(H(s * 0.137, -0.018, 0.0)): sd_ellipsoid(p, c, np.array([0.012, 0.031, 0.037])), 0.008)
            self.points[f'eye{s}'] = np.array(H(s * 0.043, 0.082, 0.006))
        mc = np.array(H(0, 0.17, -0.097))
        self.sub('mouth', 'skin', lambda p, c=mc: sd_ellipsoid(p, c, np.array([0.056, 0.085, 0.0038])), 0.003)
        self.mouth_center = mc
        self.points['jaw_hinge'] = np.array(H(0, 0.045, -0.085))
        self.points['mouth'] = np.array(H(0, 0.14, -0.097))
        # skin regions that are not their own primitive: the heart-shaped face mask round the eyes, palms
        hc = np.array(H(0, 0, 0))
        def face_mask(p):
            q = p - hc
            lobes = np.minimum(_len((q - [0.042, 0.1, 0.0]) / [0.05, 0.07, 0.052]), _len((q - [-0.042, 0.1, 0.0]) / [0.05, 0.07, 0.052]))
            return (lobes < 1.0) & (q[:, 2] < 0.035) & (q[:, 1] > 0.04)
        def mouth_region(p):   # the walls of the mouth slit (dark red inside)
            q = p - mc
            return ((q[:, 0] / 0.06) ** 2 + (q[:, 1] / 0.09) ** 2 < 1.0) & (np.abs(q[:, 2]) < 0.0075) & (q[:, 1] < 0.075)
        self.regions = [('skin', face_mask), ('mouth', mouth_region)]
        # ---- arms
        self.arms = {}
        for s in (-1, 1):
            S = np.array([s * 0.235, -0.005, sh - 0.01])
            if kind == 'player':   # rest pose: arms out and down, 60 degrees from vertical; lengths match the game's IK (0.36 + 0.36)
                d = np.array([s * np.sin(np.radians(60)), 0, -np.cos(np.radians(60))])
                El = S + 0.36 * d
                W = El + 0.34 * d
            else:                  # dummy: arms hang beside the body, fists by the floor
                El = np.array([s * 0.44, 0.07, Z(0.34)])
                W = np.array([s * 0.47, 0.11, 0.11])
            C(f'upper{s}', 'fur', S, El, 0.064, 0.05, 0.04)
            C(f'fore{s}', 'fur', El, W, 0.052, 0.04, 0.03)
            self.arms[s] = dict(shoulder=S, elbow=El, wrist=W)
            self.hand(s, W, El, open_hand=(kind == 'player'))

    def add(self, name, tag, fn, k):
        self.prims.append((name, tag, fn, k))

    def sub(self, name, tag, fn, k):
        self.cuts.append((name, tag, fn, k))

    def hand(self, s, W, El, open_hand):
        """Three-finger ape hand built in WebXR grip space (see the game's buildApeHand):
        -Z up the handle toward the thumb, +Y back along the forearm, back of the right hand +X."""
        Yg = (El - W) / np.linalg.norm(El - W)
        Zg = np.array([0.0, -1.0, 0.0])          # thumb points forward (+Y world)
        Zg = Zg - Yg * (Zg @ Yg); Zg /= np.linalg.norm(Zg)
        Xg = np.cross(Yg, Zg)
        R = rot_frame(Xg, Yg, Zg)
        origin = W - R @ np.array([s * 0.028, 0.1, 0.0])
        G = lambda v: origin + R @ np.array(v, float)
        self.arms[s]['grip'] = (origin, R)
        tag = 'skin'
        self.add(f'palm{s}', tag, lambda p, c=G((s * 0.03, 0.03, 0.0)), Rr=R: sd_ellipsoid((p - c) @ Rr, np.zeros(3), np.array([0.02, 0.055, 0.04])), 0.025)
        self.add(f'handback{s}', 'fur', lambda p, c=G((s * 0.04, 0.04, 0.0)), Rr=R: sd_ellipsoid((p - c) @ Rr, np.zeros(3), np.array([0.014, 0.055, 0.04])), 0.02)
        curl = 0.0 if open_hand else 1.0
        fingers = {}
        def chain(name, base, direction, axis, segs, angles):
            pts = [np.array(base, float)]
            d = np.array(direction, float); d /= np.linalg.norm(d)
            ax = np.array(axis, float); ax /= np.linalg.norm(ax)
            for (L, r), a in zip(segs, angles):
                # rotate d about ax by a (Rodrigues)
                d = d * np.cos(a) + np.cross(ax, d) * np.sin(a) + ax * (ax @ d) * (1 - np.cos(a))
                pts.append(pts[-1] + d * L)
            for i, (L, r) in enumerate(segs):
                r2 = segs[i + 1][1] if i + 1 < len(segs) else r * 0.85
                a = G(pts[i]); b = G(pts[i + 1])
                self.add(f'{name}{s}_{i}', tag, lambda p, a=a, b=b, r1=r, r2=r2: sd_round_cone(p, a, b, r1, r2), 0.008)
            fingers[name] = [G(q) for q in pts]
        ang = lambda base: [a * curl for a in base]
        chain('index', (s * 0.026, -0.026, -0.018), (0, -1, 0), (0, 0, -s), [(0.036, 0.0125), (0.028, 0.0115), (0.022, 0.0105)], ang([1.45, 1.5, 0.9]))
        chain('big', (s * 0.026, -0.026, 0.017), (0, -1, 0.06), (0, 0, -s), [(0.038, 0.0145), (0.03, 0.0135), (0.024, 0.0125)], ang([1.45, 1.5, 0.9]))
        tdir = np.array([-s * 0.25, -0.4, -0.88])
        # thumb curls about an axis that swings it over the palm
        yl = -tdir / np.linalg.norm(tdir); zl = np.array([0, s, 0.0]); zl = zl - yl * (zl @ yl); zl /= np.linalg.norm(zl)
        chain('thumb', (s * 0.02, 0.035, -0.03), tdir, zl, [(0.034, 0.013), (0.028, 0.012), (0.022, 0.0105)], ang([0.6, 0.7, 0.5]))
        self.arms[s]['fingers'] = fingers

    def eval(self, p, with_tags=False):
        d = None
        for name, tag, fn, k in self.prims:
            v = fn(p)
            d = v if d is None else smin(d, v, k)
        for name, tag, fn, k in self.cuts:
            d = smax(d, -fn(p), k)
        return d

    def tags(self, p):
        """Material tag per point: the closest primitive surface wins (carvings win near their surface)."""
        names = sorted({t for _, t, _, _ in self.prims + self.cuts} | {t for t, _ in getattr(self, 'regions', [])})
        best = np.full(len(p), np.inf); tag = np.zeros(len(p), int)
        for name, t, fn, k in self.prims:
            v = np.abs(fn(p))
            m = v < best; best[m] = v[m]; tag[m] = names.index(t)
        for name, t, fn, k in self.cuts:
            v = np.abs(fn(p)) * 0.6   # carved surfaces take over near their walls
            m = v < best; best[m] = v[m]; tag[m] = names.index(t)
        for t, fn in getattr(self, 'regions', []):
            m = fn(p)
            if t == 'skin': m &= np.array([names[i] for i in tag]) != 'mouth'
            tag[m] = names.index(t)
        return [names[i] for i in tag]

"""Signed-distance description of the original cartoon ape (legless, big round head, long arms,
chunky three-finger hands).

Blender coordinates: metres, +Z up, the ape faces +Y, its own left is -X, the base sits on z = 0.
The body is one smooth union of rounded primitives, so the mesh comes out as a single seamless skin.
Colour is not cut into the mesh: tone() gives every surface point a signed distance to the skin
patches (face, ears, belly, palms and fingers) and to the dark mouth, which the game turns into
clean-edged colour patches whatever the triangle layout.
"""
import numpy as np

def _len(v):
    return np.sqrt(np.sum(v * v, axis=-1))

def sd_ellipsoid(p, c, r):
    q = (p - c) / r
    k0 = _len(q)
    k1 = _len((p - c) / (r * r))
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)

def sd_sphere(p, c, r):
    return _len(p - c) - r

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

HEAD_SCALE = 1.17   # the whole head (cartoon proportions: a big head on a small body)
HAND_SCALE = 1.12   # hands, about the wrist
EYE_R = 0.041 * HEAD_SCALE
WRIST_TAPER = None  # (y at the palm, radius, y up the arm, radius) in hand units: Shady's player model's slim tapered wrist
WRIST_R = 0.044     # the game places the watch on it

class Ape:
    """kind: 'dummy' (fists, arms hanging to the floor) or 'player' (open hands, arms out, shorter torso)."""

    def __init__(self, kind='dummy'):
        self.kind = kind
        self.prims = []      # (name, tag, fn, blend)
        self.cuts = []       # subtractive: (name, tag, fn, blend)
        self.points = {}
        self.skin_regions = []    # signed distance fns: negative = skin coloured
        self.fur_regions = []     # negative = fur, wins over the skin primitives (back of the hands)
        self.mouth_regions = []   # negative = dark mouth colour
        t = 0.84 if kind == 'player' else 1.0    # torso height scale
        self.t = t
        Z = lambda z: z * t
        E = lambda name, tag, c, r, k=0.05: self.add(name, tag, lambda p, c=np.array(c, float), r=np.array(r, float): sd_ellipsoid(p, c, r), k)
        C = lambda name, tag, a, b, r1, r2, k=0.03: self.add(name, tag, lambda p, a=np.array(a, float), b=np.array(b, float): sd_round_cone(p, a, b, r1, r2), k)
        # ---- trunk: one soft bean, round belly, sloping shoulders, no muscle lines
        E('hips', 'fur', (0, -0.01, Z(0.14)), (0.2, 0.17, Z(0.15)), 0.08)
        E('belly', 'fur', (0, 0.025, Z(0.3)), (0.215, 0.185, Z(0.2)), 0.1)
        E('chest', 'fur', (0, 0.0, Z(0.5)), (0.235, 0.17, Z(0.18)), 0.1)
        sh = Z(0.6)
        for s in (-1, 1):
            E(f'shoulder{s}', 'fur', (s * 0.205, -0.005, sh - 0.01), (0.095, 0.095, 0.088), 0.08)
        C('neck', 'fur', (0, -0.01, sh - 0.04), (0, 0.0, sh + 0.14), 0.1, 0.09, 0.06)
        # pale belly patch: an oval on the front of the belly
        self.skin_regions.append(lambda p, c=np.array([0, 0.205, Z(0.3)]), r=np.array([0.142, 0.1, Z(0.185)]): sd_ellipsoid(p, c, r))
        # ---- head: big round skull, a wide soft muzzle, big wide-open eyes, cup ears, a tuft on top
        hs = HEAD_SCALE
        hz = sh + 0.285
        self.head_center = np.array([0, 0.0, hz])
        H = lambda x, y, z: np.array([x * hs, y * hs, hz + z * hs], float)
        EH = lambda name, tag, c, r, k: E(name, tag, H(*c), np.array(r) * hs, k * hs)
        EH('cranium', 'fur', (0, -0.01, 0.0), (0.17, 0.16, 0.16), 0.05)
        EH('muzzle', 'skin', (0, 0.112, -0.07), (0.102, 0.076, 0.066), 0.045)
        EH('chin', 'skin', (0, 0.098, -0.112), (0.07, 0.06, 0.034), 0.03)
        for s in (-1, 1):
            ex = (s * 0.053, 0.124, 0.014)
            eye = H(*ex)
            self.points[f'eye{s}'] = eye
            # no lids: big, wide-open round eyes set in the face mask (lid shelves read as a frown)
            EH(f'ear{s}', 'fur', (s * 0.183, -0.02, 0.005), (0.034, 0.058, 0.066), 0.035)
            self.sub(f'innerear{s}', 'skin', lambda p, c=H(s * 0.213, -0.008, 0.005): sd_ellipsoid(p, c, np.array([0.016, 0.039, 0.046]) * hs), 0.01)
            self.skin_regions.append(lambda p, c=H(s * 0.212, -0.008, 0.005): sd_ellipsoid(p, c, np.array([0.03, 0.047, 0.054]) * hs))
            self.sub(f'nostril{s}', 'mouth', lambda p, c=H(s * 0.019, 0.185, -0.038): sd_ellipsoid(p, c, np.array([0.008, 0.011, 0.0065]) * hs), 0.004)
            self.mouth_regions.append(lambda p, c=H(s * 0.019, 0.185, -0.038): sd_ellipsoid(p, c, np.array([0.0095, 0.016, 0.0085]) * hs))
            # the face mask: a round lobe round each eye, joining the muzzle below (a heart shape)
            self.skin_regions.append(lambda p, c=H(ex[0] + s * 0.004, ex[1], ex[2] - 0.004): sd_sphere(p, c, 0.066 * hs))
        for i, (a, b, r1) in enumerate([((0, 0.02, 0.13), (0.0, 0.095, 0.205), 0.034),
                                         ((-0.032, -0.012, 0.135), (-0.058, 0.03, 0.198), 0.028),
                                         ((0.032, -0.012, 0.135), (0.06, 0.035, 0.192), 0.028)]):
            C(f'tuft{i}', 'fur', H(*a), H(*b), r1 * hs, 0.006 * hs, 0.03 * hs)
        # mouth: a wide smile cut into the muzzle (corners turned up), dark inside
        mc = H(0, 0.168, -0.086)
        def smile(p, c=mc, grow=0.0):
            q = (p - c) / hs
            q = np.stack([q[:, 0], q[:, 1], q[:, 2] - 2.4 * q[:, 0] ** 2], axis=1)
            return sd_ellipsoid(q, np.zeros(3), np.array([0.064 + grow, 0.05 + grow, 0.0042 + grow])) * hs
        self.sub('mouth', 'mouth', smile, 0.003)
        self.mouth_regions.append(lambda p: smile(p, grow=0.002))
        self.mouth_center = mc
        self.points['jaw_hinge'] = H(0, 0.055, -0.086)
        self.points['mouth'] = H(0, 0.15, -0.086)
        self.head_prims = {'cranium', 'muzzle', 'chin'} | {f'{k}{s}' for k in ('ear',) for s in (-1, 1)} | {f'tuft{i}' for i in range(3)}
        # the brain fills the skull (organs are fitted to this, see build_organs.py)
        self.brain = dict(center=H(0, -0.04, 0.02), scale=1.34 * hs)
        # ---- arms: thick soft tubes
        self.arms = {}
        for s in (-1, 1):
            S = np.array([s * 0.225, -0.005, sh - 0.015])
            if kind == 'player':   # rest pose: arms out and down, 60 degrees from vertical; lengths match the game's IK (0.36 + 0.34)
                d = np.array([s * np.sin(np.radians(60)), 0, -np.cos(np.radians(60))])
                El = S + 0.36 * d
                W = El + 0.34 * d
            else:                  # dummy: arms hang out beside the round body, fists near the floor. Seen from the
                # front the arm is one straight line, 36 degrees out (clear of the belly); the elbow bends only a
                # little and only forward, like a resting arm (a sideways kink at the elbow looked broken)
                al, be, bd = np.radians([36, 12, 18])
                du = np.array([s * np.sin(al) * np.cos(be), np.sin(be), -np.cos(al) * np.cos(be)])
                ax = np.cross(du, [0.0, 1.0, 0.0]); ax /= np.linalg.norm(ax)
                df = du * np.cos(bd) + np.cross(ax, du) * np.sin(bd)   # du turned toward the front
                El = S + 0.338 * du
                W = El + 0.226 * df
            C(f'upper{s}', 'fur', S, El, 0.072, 0.058, 0.05)
            C(f'fore{s}', 'fur', El, W, 0.058, WRIST_R - 0.006, 0.035)
            self.arms[s] = dict(shoulder=S, elbow=El, wrist=W)
            self.hand(s, W, El, open_hand=(kind == 'player'))

    def add(self, name, tag, fn, k):
        self.prims.append((name, tag, fn, k))

    def sub(self, name, tag, fn, k):
        self.cuts.append((name, tag, fn, k))

    def hand(self, s, W, El, open_hand):
        """Chunky three-finger hand built in WebXR grip space (see the game's buildApeHand):
        -Z up the handle toward the thumb, +Y back along the forearm, back of the right hand +X.
        Palm, fingers and thumb are skin; the back of the hand and the wrist are furry."""
        Yg = (El - W) / np.linalg.norm(El - W)
        Zg = np.array([0.0, -1.0, 0.0])          # thumb points forward (+Y world)
        Zg = Zg - Yg * (Zg @ Yg); Zg /= np.linalg.norm(Zg)
        Xg = np.cross(Yg, Zg)
        R = rot_frame(Xg, Yg, Zg)
        origin = W - R @ np.array([s * 0.028, 0.1, 0.0])
        wr = np.array([s * 0.028, 0.1, 0.0])
        k = HAND_SCALE
        G = lambda v: origin + R @ (wr + (np.array(v, float) - wr) * k)
        self.arms[s]['grip'] = (origin, R)
        local = lambda p: wr + (((p - origin) @ R) - wr) / k   # world -> grip space, unscaled hand units
        # palm: a soft flat block; wrist: a furry ruff the forearm runs into
        self.add(f'palm{s}', 'skin', lambda p: sd_ellipsoid(local(p), np.array([s * 0.032, 0.034, 0.0]), np.array([0.026, 0.056, 0.046])) * k, 0.03)
        # (only a little fuller than the forearm end, which moves with the hand, so the two read as one arm)
        if WRIST_TAPER:   # a slim wrist: a cone from the hand, narrow at the palm, widening up into the forearm
            ya, ra, yb, rb = WRIST_TAPER
            self.add(f'wrist{s}', 'fur', lambda p, a=G((s * 0.03, ya, 0)), b=G((s * 0.028, yb, 0)): sd_round_cone(p, a, b, ra * k, rb * k), 0.03)
        else:
            self.add(f'wrist{s}', 'fur', lambda p, a=G((s * 0.03, 0.07, 0)), b=origin + R @ np.array([s * 0.028, 0.135, 0]): sd_round_cone(p, a, b, WRIST_R, WRIST_R - 0.002), 0.03)
        # fur over the back of the hand, stopping short of the knuckles in a rounded edge
        self.fur_regions.append(lambda p: sd_ellipsoid(local(p), np.array([s * 0.075, 0.07, 0.0]), np.array([0.05, 0.085, 0.068])) * k)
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
                r2 = segs[i + 1][1] if i + 1 < len(segs) else r * 0.92
                a = G(pts[i]); b = G(pts[i + 1])
                self.add(f'{name}{s}_{i}', 'skin', lambda p, a=a, b=b, r1=r * k, r2=r2 * k: sd_round_cone(p, a, b, r1, r2), 0.01)
            fingers[name] = [G(q) for q in pts]
        ang = lambda base: [a * curl for a in base]
        chain('index', (s * 0.03, -0.012, -0.021), (0, -1, 0), (0, 0, -s), [(0.036, 0.0185), (0.028, 0.0172), (0.022, 0.016)], ang([1.4, 1.45, 0.9]))
        chain('big', (s * 0.03, -0.012, 0.021), (0, -1, 0.04), (0, 0, -s), [(0.038, 0.0195), (0.03, 0.0182), (0.023, 0.017)], ang([1.4, 1.45, 0.9]))
        tdir = np.array([-s * 0.25, -0.4, -0.88])
        # thumb curls about an axis that swings it over the palm
        yl = -tdir / np.linalg.norm(tdir); zl = np.array([0, s, 0.0]); zl = zl - yl * (zl @ yl); zl /= np.linalg.norm(zl)
        chain('thumb', (s * 0.022, 0.036, -0.032), tdir, zl, [(0.033, 0.0185), (0.027, 0.0172), (0.021, 0.016)], ang([0.6, 0.7, 0.5]))
        self.arms[s]['fingers'] = fingers

    def eval(self, p):
        d = None
        for name, tag, fn, k in self.prims:
            v = fn(p)
            d = v if d is None else smin(d, v, k)
        for name, tag, fn, k in self.cuts:
            d = smax(d, -fn(p), k)
        return d

    def tone(self, p):
        """Per surface point: (skin, mouth) signed distances, negative inside the skin patches / the dark mouth.
        Skin primitives (muzzle, palms, fingers) own the surface nearer to them than to any fur primitive;
        the skin regions (face mask, belly, inner ears) add patches; fur regions (back of the hand) take them away."""
        inf = np.full(len(p), np.inf)
        dsk, dfur = inf.copy(), inf.copy()
        for name, tag, fn, k in self.prims:
            v = np.abs(fn(p))
            if tag == 'skin': dsk = np.minimum(dsk, v)
            else: dfur = np.minimum(dfur, v)
        skin = dsk - dfur
        for fn in self.skin_regions: skin = np.minimum(skin, fn(p))
        for fn in self.fur_regions: skin = np.maximum(skin, -fn(p))
        mouth = inf.copy()
        for fn in self.mouth_regions: mouth = np.minimum(mouth, fn(p))
        return skin, mouth

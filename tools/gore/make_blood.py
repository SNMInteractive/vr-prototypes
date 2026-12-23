#!/usr/bin/env python3
"""The shapes blood makes on floors and walls: 20 of them, 256 px each, in assets/gore/blood.webp (4 across, 5 down).

  row 0  pools            row 1  two splats of big drops, with spikes and satellites; two smears (dragged along x)
  row 4  prints of bloody hands: two of the left one, two of the right
  row 2  drops that came in at a slant (flying toward +x)      row 3  a splat on a wall with runs going down

Grey is how thick the blood lies: 0.3 is the edge. gore/blood.js draws everything above a level that sinks from 1 to
0.3, so a pool spreads along its own shape and a run creeps down the wall.

  python3 make_blood.py [preview.jpg]
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter

R = np.random.default_rng(11)
N, SS = 256, 2
M = N * SS
Y, X = np.mgrid[0:M, 0:M]
X = (X + 0.5) / M * 2 - 1
Y = 1 - (Y + 0.5) / M * 2            # -1 .. 1, up is up


def lumps(sigma, seed):
    a = gaussian_filter(np.random.default_rng(seed).normal(size=(M, M)), sigma * M / 512, mode='wrap')
    return a / a.std()


def blobs(list_):
    """Round blots that run together where they are near."""
    f = np.zeros((M, M))
    for x, y, r, *stretch in list_:
        sx, sy, a = (stretch + [1, 1, 0])[:3] if stretch else (1, 1, 0)
        dx, dy = X - x, Y - y
        c, s = np.cos(a), np.sin(a)
        u, v = (dx * c + dy * s) / (r * sx), (-dx * s + dy * c) / (r * sy)
        f += np.exp(-1.6 * (u * u + v * v))
    return f


def field(mask, soft, floor=0.3):
    """Thickness from the outline: 0.3 on it, rising to 1 `soft` further in, falling off quickly outside."""
    inn = distance_transform_edt(mask) / M * 2
    out = distance_transform_edt(~mask) / M * 2
    f = np.where(mask, floor + (1 - floor) * (1 - np.exp(-inn / soft)), floor * np.exp(-out / 0.02))
    return gaussian_filter(f, 0.8 * SS)


def edge(f):
    e = np.clip((1 - np.maximum(np.abs(X), np.abs(Y))) / 0.04, 0, 1)
    return f * e


def pool(k):
    l = [(0, 0, 0.62)]
    for _ in range(11):
        a, d = R.uniform(0, 6.283), R.uniform(0.35, 0.68)
        l.append((np.cos(a) * d, np.sin(a) * d, R.uniform(0.12, 0.34)))
    f = blobs(l) + 0.05 * lumps(26, k) + 0.02 * lumps(9, k + 50)
    for _ in range(12):                               # drops round it
        a, d = R.uniform(0, 6.283), R.uniform(0.8, 0.94)
        f = np.maximum(f, 0.98 * blobs([(np.cos(a) * d, np.sin(a) * d, R.uniform(0.012, 0.04))]))
    return edge(field(f > 0.52, 0.2))


def splat(k):
    n = R.integers(9, 15)
    A = np.arctan2(Y, X)
    D = np.hypot(X, Y)
    r = np.full((M, M), 0.32) + 0.035 * lumps(30, k)
    m = np.zeros((M, M), bool)
    for i in range(n):                                # spikes
        a = (i + R.uniform(-0.35, 0.35)) / n * 6.283
        long, w = 0.33 + 0.5 * R.random() ** 2.4, R.uniform(0.03, 0.1)
        da = np.angle(np.exp(1j * (A - a)))
        across, along = D * np.sin(da), D * np.cos(da)
        t = np.clip(along / long, 0, 1)
        m |= (along > 0) & (along < long) & (np.abs(across) < w * (1 - t) ** 0.7 + 0.008 * (t < 0.98))
        if R.random() < 0.75:                         # the bead at the end, and one that flew on
            rr = R.uniform(0.018, 0.034)
            m |= np.hypot(X - np.cos(a) * long, Y - np.sin(a) * long) < rr
        if R.random() < 0.6:
            d = min(0.94, long + R.uniform(0.07, 0.25)); rr = R.uniform(0.01, 0.026)
            m |= np.hypot(X - np.cos(a) * d, Y - np.sin(a) * d) < rr
    return edge(field((D < r) | m, 0.09))


def smear(k):
    lines = gaussian_filter(np.random.default_rng(k).normal(size=(M, M)), (1.6 * SS, 60 * SS), mode='wrap')
    lines /= lines.std()
    wide = 0.42 + 0.05 * lumps(24, k)
    f = 0.62 + 0.2 * lines + 0.05 * lumps(3, k + 9) - 1.5 * np.clip(np.abs(Y) - wide * 0.55, 0, 1) - 0.75 * np.clip(np.abs(X + 0.1) - 0.35, 0, 1) ** 1.1
    f = np.where(f > 0.3, 0.3 + (f - 0.3) * 0.8, f * 0.8)          # thin: it was wiped on
    return edge(gaussian_filter(np.clip(f, 0, 0.72), 0.8 * SS))


def slant(k):
    w = R.uniform(0.17, 0.25)
    m = ((X + 0.35) / 0.42) ** 2 + (Y / w) ** 2 < 1 + 0.06 * lumps(20, k)
    end = R.uniform(0.35, 0.7)
    t = np.clip((X + 0.1) / (end + 0.1), 0, 1)        # the tail it drew out
    m |= (X > -0.1) & (X < end) & (np.abs(Y - 0.02 * np.sin(X * 9 + k)) < w * 0.62 * (1 - t) ** 1.2 + 0.012)
    for _ in range(R.integers(4, 9)):                 # drops thrown on ahead
        x = R.uniform(0.25, 0.92); y = R.normal(0, 0.1 + 0.12 * x); rr = R.uniform(0.01, 0.035)
        m |= ((X - x) / (rr * R.uniform(1.6, 3.4))) ** 2 + ((Y - y) / rr) ** 2 < 1
    return edge(field(m, 0.08))


def run(k):
    l = [(0, 0.62, 0.2)] + [(R.uniform(-0.24, 0.24), 0.62 + R.uniform(-0.12, 0.16), R.uniform(0.06, 0.13)) for _ in range(6)]
    m = blobs(l) + 0.05 * lumps(16, k) > 0.55
    for _ in range(9):
        a, d = R.uniform(0, 6.283), R.uniform(0.2, 0.36)
        m |= np.hypot(X - np.cos(a) * d * 1.3, Y - 0.62 - np.sin(a) * d) < R.uniform(0.01, 0.03)
    f = field(m, 0.09)
    for x in np.linspace(-0.2, 0.2, R.integers(2, 5)) + R.uniform(-0.03, 0.03, 1):   # runs: thin, a heavy bead at the foot
        long, w = R.uniform(0.6, 1.45), R.uniform(0.016, 0.03)
        cx = x + 0.018 * np.sin(Y * R.uniform(5, 9) + k)
        s = np.clip((0.6 - Y) / long, 0, 1)
        half = w * (0.75 + 0.25 * np.sin(Y * 23 + k)) * (1.25 - 0.4 * s) + w * 0.9 * np.exp(-((s - 0.965) / 0.03) ** 2)
        d = np.abs(X - cx) / half
        level = 0.97 - 0.6 * s                        # how late it gets here
        g = np.where((Y < 0.62) & (s < 1), level * np.clip(1.25 - 0.25 * d ** 4, 0, 1) * (d < 1.6) * np.clip((1.45 - d) / 0.45, 0, 1), 0)
        f = np.maximum(f, gaussian_filter(np.clip(g, 0, 1), 1.0 * SS))
    return edge(f)


# the hand that was set down in it: the left one, palm, two thick fingers ahead (up) and the thumb to the right
def print_(k, flip):
    r = np.random.default_rng(k + 90)
    x = -X if flip else X
    def seg(x0, y0, x1, y1, w0, w1):                  # a finger, joint to tip
        dx, dy = x1 - x0, y1 - y0
        t = np.clip(((x - x0) * dx + (Y - y0) * dy) / (dx * dx + dy * dy), 0, 1)
        return np.hypot(x - x0 - dx * t, Y - y0 - dy * t) / (w0 + (w1 - w0) * t)
    j = lambda s=0.02: r.normal(0, s)
    parts = [seg(-0.12, -0.42 + j(), 0.12, -0.36 + j(), 0.3, 0.27), seg(-0.22, -0.18, 0.2, -0.16, 0.2, 0.19),      # heel and ball of the palm
             seg(-0.24, 0.12, -0.31 + j(), 0.34, 0.115, 0.12), seg(-0.32, 0.47, -0.34 + j(), 0.7 + j(), 0.125, 0.115),
             seg(0.14, 0.14, 0.17 + j(), 0.38, 0.115, 0.12), seg(0.18, 0.5, 0.19 + j(), 0.77 + j(), 0.125, 0.115),
             seg(0.44, -0.2, 0.56 + j(), -0.02, 0.11, 0.115), seg(0.61, 0.08, 0.68 + j(), 0.25 + j(), 0.12, 0.105)]
    d = np.min([p for p in parts], 0) + 0.05 * lumps(26, k)
    press = np.clip((1.06 - d) / 0.16, 0, 1)           # pressed out to a rim, thin in the middle
    rim = np.exp(-((d - 0.86) / 0.1) ** 2)
    skin = 0.5 + 0.5 * np.sin((np.hypot(x * 1.1, Y - 0.1) + 0.02 * lumps(7, k + 2)) * 150)   # the lines of the skin
    f = press * (0.56 + 0.14 * rim + 0.1 * lumps(9, k + 1) + 0.09 * lumps(3, k + 3) - 0.1 * skin)
    return edge(gaussian_filter(np.clip(f, 0, 0.95), 0.6 * SS))


cells = [pool(k) for k in range(4)] + [splat(k + 10) for k in range(2)] + [smear(k + 40) for k in range(2)] + [slant(k + 20) for k in range(4)] + [run(k + 30) for k in range(4)] + [print_(0, False), print_(1, False), print_(0, True), print_(1, True)]
small = [c.reshape(N, SS, N, SS).mean((1, 3)) for c in cells]
sheet = np.concatenate([np.concatenate(small[r * 4:r * 4 + 4], 1) for r in range(5)], 0)
out = Path(__file__).resolve().parents[2] / '03-ape-gore-playground/assets/gore/blood.webp'
Image.fromarray((np.clip(sheet, 0, 1) * 255).astype(np.uint8)).save(out, quality=82, method=6)
print(out.name, out.stat().st_size // 1024, 'KB')
if len(sys.argv) > 1:
    p = np.clip((sheet - 0.3) / 0.7, 0, 1)
    Image.fromarray((np.stack([np.where(sheet > 0.3, 170 - 130 * p, 235), np.where(sheet > 0.3, 10, 235), np.where(sheet > 0.3, 14, 235)], -1)).astype(np.uint8)).save(sys.argv[1], quality=88)

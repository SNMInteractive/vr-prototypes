#!/usr/bin/env python3
"""Blood while it bursts apart in the air: assets/gore/burst.webp, 4 x 2 pictures of 256 px. Grey is how thick it is.

  row 0  two fans thrown toward +x, seen from the side; two crowns coming at you. Everything above a level is drawn,
         and gore/blood.js raises that level as the burst flies: first a torn sheet, then a web of strings, then beads
  row 1  four puffs of fine spray (mist): soft, with the bigger drops in it

  python3 make_burst.py [preview.jpg]
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

N, SS = 256, 2
M = N * SS
Y, X = np.mgrid[0:M, 0:M]
X = (X + 0.5) / M * 2 - 1
Y = 1 - (Y + 0.5) / M * 2


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def lumps(sigma, seed):
    a = gaussian_filter(np.random.default_rng(seed).normal(size=(M, M)), sigma * M / 512, mode='wrap')
    return a / a.std()


def web(u, v, n_u, n_v, r, wrap=False):
    """Strings along the borders of cells that are longer in u than in v, thick knots where they meet."""
    pts = np.stack([r.uniform(-0.1, 1.1, n_u * n_v), r.uniform(-0.05, 1.05, n_u * n_v) if not wrap else r.uniform(0, 1, n_u * n_v)], 1)
    if wrap:
        pts = np.concatenate([pts, pts + [0, 1], pts - [0, 1]])
    k = np.array([n_u, n_v])
    d, _ = cKDTree(pts * k).query(np.stack([u.ravel() * n_u, v.ravel() * n_v], 1), k=3)
    d = d.reshape(M, M, 3)
    return d[..., 1] - d[..., 0], d[..., 2] - d[..., 0]


def fingers(t, r, n, low, sharp):
    """How far the burst reaches at t (0..1 across it): long thin fingers between bays."""
    f = np.full(t.shape, low)
    for i in range(n):
        at, w, long = (i + r.uniform(-0.35, 0.35)) / n, r.uniform(0.25, 0.6) / n, low + (1 - low) * r.random() ** 0.8
        d = np.abs(np.angle(np.exp(2j * np.pi * (t - at)))) / (2 * np.pi)
        f = np.maximum(f, low + (long - low) * np.exp(-(d / w) ** sharp))
    return f


def beads(f, spots):
    for x, y, rr, long, a in spots:
        c, s = np.cos(a), np.sin(a)
        u, v = ((X - x) * c + (Y - y) * s) / (rr * long), (-(X - x) * s + (Y - y) * c) / rr
        f = np.maximum(f, 1.25 * np.exp(-0.9 * (u * u + v * v) ** 1.3))
    return f


def burst(k, crown):
    r = np.random.default_rng(100 + k)
    wx, wy = 0.03 * lumps(34, k + 1) + 0.012 * lumps(12, k + 2), 0.03 * lumps(34, k + 3) + 0.012 * lumps(12, k + 4)
    if crown:
        D, A = np.hypot(X + wx, Y + wy), np.arctan2(Y + wy, X + wx) / (2 * np.pi) + 0.5
        reach = 0.95 * fingers(A, r, 13, 0.5, 1.6)
        s, t = D / reach, A
        e, node = web(D ** 0.8, A, 5, 15, r, True)
        body = step(1.0, 0.8, s) * (0.75 + 0.25 * step(0.0, 0.5, D))
    else:
        px, py = X + 0.97 + wx, Y + wy
        D, A = np.hypot(px, py) / 1.92, np.arctan2(py, px) / 1.5 + 0.5          # a fan of 86 degrees
        reach = fingers(np.clip(A, 0, 1), r, 8, 0.5, 1.5) * (0.62 + 0.38 * np.sin(np.pi * np.clip(A, 0, 1)) ** 0.6)
        s, t = D / reach, np.clip(A, 0, 1)
        e, node = web(D ** 0.75, A, 6, 7, r)
        body = step(1.0, 0.82, s) * step(0.0, 0.09, A) * step(1.0, 0.91, A)
    wide = 0.2 + 0.12 * np.clip(1 - D, 0, 1) + 0.035 * lumps(18, k + 7)         # thick near where it came from
    string = np.exp(-(e / np.maximum(wide, 0.05)) ** 2) * (0.72 + 0.16 * lumps(15, k + 8))
    knot = np.exp(-(node / 0.42) ** 2)
    film = 0.36 + 0.07 * lumps(20, k + 9) - 0.16 * D                             # what still spans between them
    f = np.maximum(film, 0.16 + 0.62 * np.clip(string, 0, 1.1) + 0.32 * knot * string) * body
    spots = []
    for _ in range(46):                                                         # drops that got ahead of it
        if crown:
            a, d = r.uniform(0, 6.283), r.uniform(0.5, 0.95)
            spots.append((np.cos(a) * d, np.sin(a) * d, r.uniform(0.008, 0.026), r.uniform(1, 2.6), a))
        else:
            a, d = r.normal(0, 0.27), r.uniform(0.75, 1.9)
            x, y = -0.97 + np.cos(a) * d, np.sin(a) * d
            if abs(y) < 0.94 and x < 0.94:
                spots.append((x, y, r.uniform(0.008, 0.026), r.uniform(1.2, 3.4), a))
    f = beads(f, spots)
    edge = np.clip((1 - np.maximum(np.abs(X), np.abs(Y))) / 0.05, 0, 1)
    return gaussian_filter(np.clip(f, 0, 1), 0.7 * SS) * edge


def mist(k):
    r = np.random.default_rng(200 + k)
    D = np.hypot(X, Y)
    haze = 0.5 + 0.22 * lumps(42, k + 20) + 0.13 * lumps(17, k + 21) + 0.07 * lumps(7, k + 22)
    haze = np.clip(haze, 0, 1) * step(0.97, 0.15, D + 0.07 * lumps(40, k + 23)) ** 1.5
    dots = np.zeros((M, M))
    n = 2600
    a, d = r.uniform(0, 6.283, n), np.abs(r.normal(0, 0.42, n))
    x, y, rr = np.cos(a) * d, np.sin(a) * d, 0.0035 + 0.011 * r.random(n) ** 5
    for i in np.nonzero(d < 0.93)[0]:
        cx, cy, w = int((x[i] + 1) / 2 * M), int((1 - y[i]) / 2 * M), int(rr[i] * M * 1.1) + 2
        sl = (slice(max(0, cy - w), cy + w + 1), slice(max(0, cx - w), cx + w + 1))
        dots[sl] = np.maximum(dots[sl], np.clip(1.6 - 1.2 * np.hypot(X[sl] - x[i], Y[sl] - y[i]) / rr[i], 0, 1))
    return np.clip(0.55 * haze + 0.75 * dots * step(0.95, 0.5, D), 0, 1)


cells = [burst(0, False), burst(1, False), burst(2, True), burst(3, True)] + [mist(k) for k in range(4)]
small = [c.reshape(N, SS, N, SS).mean((1, 3)) for c in cells]
sheet = np.concatenate([np.concatenate(small[r * 4:r * 4 + 4], 1) for r in range(2)], 0)
out = Path(__file__).resolve().parents[2] / '03-ape-gore-playground/assets/gore/burst.webp'
Image.fromarray((np.clip(sheet, 0, 1) * 255).astype(np.uint8)).save(out, quality=80, method=6)
print(out.name, out.stat().st_size // 1024, 'KB')
if len(sys.argv) > 1:
    rows = []
    for lv in (0.18, 0.34, 0.5, 0.7):
        rows.append(np.where(sheet[:N] > lv, 30 + 90 * (sheet[:N] - lv), 235))
    rows.append(235 - 200 * sheet[N:])
    g = np.concatenate(rows, 0)
    Image.fromarray(np.clip(g, 0, 255).astype(np.uint8)).save(sys.argv[1], quality=88)

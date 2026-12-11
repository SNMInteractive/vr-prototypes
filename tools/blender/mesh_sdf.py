"""Sample an Ape SDF on a grid and run marching cubes (numpy + scikit-image)."""
import numpy as np
from skimage import measure

def mesh_sdf(ape, lo, hi, step=0.004):
    lo = np.array(lo, float); hi = np.array(hi, float)
    n = np.ceil((hi - lo) / step).astype(int) + 1
    xs = lo[0] + np.arange(n[0]) * step
    ys = lo[1] + np.arange(n[1]) * step
    zs = lo[2] + np.arange(n[2]) * step
    vol = np.empty((n[0], n[1], n[2]), np.float32)
    X, Y = np.meshgrid(xs, ys, indexing='ij')
    for k, z in enumerate(zs):   # one z slice at a time keeps memory small
        p = np.stack([X.ravel(), Y.ravel(), np.full(X.size, z)], axis=1)
        vol[:, :, k] = ape.eval(p).reshape(X.shape)
    verts, faces, normals, _ = measure.marching_cubes(vol, level=0.0, spacing=(step, step, step))
    verts += lo
    return verts, faces

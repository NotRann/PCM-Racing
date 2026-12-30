"""Original vehicle bodies for PCM Racing, modelled as smooth solids (signed distance fields).

Axes are the game's: x right, y up, the nose towards -z, metres, wheels standing on y = 0.
A body is meshed finely, moved exactly onto the solid, cut along curves into paint, glass, lamps and
trim, and given normals and ambient shadow from the solid itself. Nothing is traced or scanned.
"""
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.ndimage import map_coordinates
from shapely.geometry import LineString, Polygon, Point
from skimage.draw import polygon2mask
from skimage.measure import marching_cubes

PARTS = ['paint', 'glass', 'trim', 'head', 'tail', 'rim', 'plate', 'tint', 'gap', 'chrome', 'lens',
         'rubber', 'cabin', 'fabric', 'roofliner', 'display', 'mirror', 'metal', 'signal', 'lower', 'stitch']
PART = {n: i for i, n in enumerate(PARTS)}


def smax(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.maximum(a, b) + h * h * k * 0.25


def smin(a, b, k):
    return -smax(-a, -b, k)


def spline_loop(points, step=0.01):
    """Closed curve through points; a point given as (a, b, 'c') is a sharp corner."""
    pts = [p[:2] for p in points]
    sharp = [i for i, p in enumerate(points) if len(p) > 2]
    if not sharp:
        p = np.array(pts + [pts[0]], float)
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
        cs = CubicSpline(s, p, bc_type='periodic')
        return cs(np.arange(0, s[-1], step))
    out = []
    n = len(pts)
    for a, b in zip(sharp, sharp[1:] + [sharp[0] + n]):
        seg = np.array([pts[i % n] for i in range(a, b + 1)], float)
        if len(seg) == 2:
            out.append(seg[:1])
            continue
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(seg, axis=0).T))]
        cs = PchipInterpolator(s, seg)
        out.append(cs(np.arange(0, s[-1], step)))
    return np.vstack(out)


class Shape2:
    """Signed distance to a closed curve, as a smooth lookup. Negative inside."""

    def __init__(self, loop, cell=0.004, pad=0.6):
        self.lo = loop.min(0) - pad
        self.cell = cell
        n = np.ceil((loop.max(0) + pad - self.lo) / cell).astype(int) + 1
        fine = polygon2mask(tuple(n), (loop - self.lo) / cell)
        # Exact distance to the segments, so that highlights run smoothly over the solid.
        from scipy.spatial import cKDTree
        q = loop
        r = np.roll(loop, -1, 0)
        sub = [a + (b - a) * t for a, b in zip(q, r) for t in np.arange(0, 1, max(cell, 1e-3) / max(np.hypot(*(b - a)), 1e-6))]
        idx = np.concatenate([np.full(max(len(np.arange(0, 1, max(cell, 1e-3) / max(np.hypot(*(b - a)), 1e-6))), 1), i) for i, (a, b) in enumerate(zip(q, r))])
        g = np.stack(np.meshgrid(self.lo[0] + np.arange(n[0]) * cell, self.lo[1] + np.arange(n[1]) * cell, indexing='ij'), -1).reshape(-1, 2)
        near = cKDTree(np.array(sub)).query(g)[1]
        best = np.full(len(g), 9.0)
        for o in (-1, 0, 1):
            i = (idx[near] + o) % len(q)
            e = r[i] - q[i]
            t = np.clip(np.einsum('ij,ij->i', g - q[i], e) / np.maximum(np.einsum('ij,ij->i', e, e), 1e-12), 0, 1)
            best = np.minimum(best, np.hypot(*(g - q[i] - t[:, None] * e).T))
        d = best.reshape(tuple(n)) * np.where(fine, -1, 1)
        self.d = d.astype(np.float64)

    def __call__(self, a, b):
        q = np.array([(a - self.lo[0]) / self.cell, (b - self.lo[1]) / self.cell])
        return map_coordinates(self.d, q.reshape(2, -1), order=1, mode='nearest').reshape(np.shape(a))


def rounded(points, r=0.03):
    """Polygon with rounded corners as a Shape2."""
    p = Polygon(points).buffer(0)
    q = p.buffer(-r).buffer(r, quad_segs=10)
    return Shape2(np.array(q.exterior.coords)[:-1], cell=0.003, pad=0.25)


def curve(rows):
    a = np.array(rows, float)
    return PchipInterpolator(a[:, 0], a[:, 1], extrapolate=True)


def box(p, c, h, r):
    q = np.abs(p - np.array(c)) - (np.array(h) - r)
    return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - r


def capsule(p, a, b, r):
    a, b = np.array(a, float), np.array(b, float)
    t = np.clip(((p - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * (b - a), axis=-1) - r


def rot(p, axis, deg, about=(0, 0, 0)):
    a = np.radians(deg)
    c, s = np.cos(a), np.sin(a)
    m = {'x': [[1, 0, 0], [0, c, -s], [0, s, c]], 'y': [[c, 0, s], [0, 1, 0], [-s, 0, c]],
         'z': [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[axis]
    return (p - np.array(about)) @ np.array(m) + np.array(about)


class Mesh:
    def __init__(self, v=None, n=None, f=None, part=None, ao=None, uv=None):
        self.v = np.zeros((0, 3)) if v is None else np.asarray(v, float)
        self.n = np.zeros((0, 3)) if n is None else np.asarray(n, float)
        self.f = np.zeros((0, 3), int) if f is None else np.asarray(f, int)
        self.part = np.zeros(len(self.v), int) if part is None else np.asarray(part, int)
        self.ao = np.ones(len(self.v)) if ao is None else np.asarray(ao, float)
        self.uv = np.zeros((len(self.v), 2)) if uv is None else np.asarray(uv, float)

    def moved(self, d):
        return Mesh(self.v + np.array(d), self.n, self.f, self.part, self.ao, self.uv)

    def mirrored(self):
        s = np.array([-1, 1, 1])
        return Mesh(self.v * s, self.n * s, self.f[:, ::-1], self.part, self.ao, self.uv)

    def turned(self, axis, deg, about=(0, 0, 0)):
        return Mesh(rot(self.v, axis, -deg, about), rot(self.n, axis, -deg), self.f, self.part, self.ao, self.uv)

    def only(self, keep):
        f = self.f[keep]
        used, inv = np.unique(f, return_inverse=True)
        return Mesh(self.v[used], self.n[used], inv.reshape(-1, 3), self.part[used], self.ao[used], self.uv[used])

    def having(self, *names):
        ids = [PART[n] for n in names]
        return self.only(np.isin(self.part[self.f[:, 0]], ids))

    def without(self, *names):
        ids = [PART[n] for n in names]
        return self.only(~np.isin(self.part[self.f[:, 0]], ids))

    def painted(self, name):
        return Mesh(self.v, self.n, self.f, np.full(len(self.v), PART[name]), self.ao, self.uv)


def join(*meshes):
    meshes = [m for m in meshes if m is not None and len(m.f)]
    if not meshes:
        return Mesh()
    off = np.cumsum([0] + [len(m.v) for m in meshes])
    return Mesh(np.vstack([m.v for m in meshes]), np.vstack([m.n for m in meshes]),
                np.vstack([m.f + o for m, o in zip(meshes, off)]),
                np.concatenate([m.part for m in meshes]), np.concatenate([m.ao for m in meshes]),
                np.vstack([m.uv for m in meshes]))


def gradient(f, p, e=0.004):
    g = np.stack([f(p + d) - f(p - d) for d in np.eye(3) * e], -1)
    return g / np.maximum(np.linalg.norm(g, axis=-1, keepdims=True), 1e-9)


def solid(f, lo, hi, cell, part='paint', half=False, ao=True):
    """Mesh of f = 0. With `half`, only x >= 0 is built and then mirrored."""
    lo, hi = np.array(lo, float), np.array(hi, float)
    if half:
        lo[0] = 0
    n = np.ceil((hi - lo) / cell).astype(int) + 1
    ax = [lo[i] + np.arange(n[i]) * cell for i in range(3)]
    vol = np.empty(n, np.float32)
    for i in range(0, n[0], 12):
        g = np.stack(np.meshgrid(ax[0][i:i + 12], ax[1], ax[2], indexing='ij'), -1)
        vol[i:i + 12] = f(g)
    v, faces, _, _ = marching_cubes(vol, 0, spacing=(cell,) * 3)
    v += lo
    edge = v[:, 0] < 1e-6 if half else np.zeros(len(v), bool)
    for _ in range(3):
        d = f(v)
        g = gradient(f, v)
        step = np.clip(d, -cell, cell)[:, None] * g
        v = v - step
        if half:
            v[edge, 0] = 0
    nrm = gradient(f, v, 0.008)
    faces = faces[:, ::-1]
    # Winding follows the normal.
    c = np.cross(v[faces[:, 1]] - v[faces[:, 0]], v[faces[:, 2]] - v[faces[:, 0]])
    if (np.einsum('ij,ij->i', c, nrm[faces[:, 0]]) < 0).mean() > 0.5:
        faces = faces[:, ::-1]
    area = np.linalg.norm(np.cross(v[faces[:, 1]] - v[faces[:, 0]], v[faces[:, 2]] - v[faces[:, 0]]), axis=1)
    faces = faces[area > 1e-9]
    if half:
        nrm[edge, 0] = 0
        nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)
    m = Mesh(v, nrm, faces, np.full(len(v), PART[part]))
    if ao:
        m.ao = shade(f, v, nrm)
    if half:
        m = join(m, m.mirrored())
    return m


def shade(f, v, n):
    """How open the surroundings are, from the solid itself, and the ground below."""
    a = np.zeros(len(v))
    for d, w in ((0.03, 0.35), (0.09, 0.3), (0.22, 0.2), (0.45, 0.15)):
        a += w * np.clip(f(v + n * d) / d, 0, 1)
    low = np.clip(v[:, 1] / 0.5, 0, 1) ** 0.6
    down = np.clip(-n[:, 1], 0, 1)
    return np.clip(a, 0, 1) * (1 - 0.75 * down * (1 - 0.3 * low)) * (0.55 + 0.45 * low)


def cut(m, g, inside, where=None):
    """Splits triangles along g(v) = 0 and gives the inner side the part `inside`."""
    val = g(m.v)
    # Vertices almost on the line would leave slivers.
    val = np.where(np.abs(val) < 1e-5, 1e-5, val)
    act = np.ones(len(m.f), bool) if where is None else where(m.v[m.f].mean(1), m.n[m.f].mean(1))
    s = val[m.f] < 0
    k = s.sum(1)
    full = act & (k == 3)
    split = act & (k > 0) & (k < 3)
    keep = ~(full | split)
    v, n, ao, part = [m.v], [m.n], [m.ao], [m.part]
    faces = [m.f[keep]]
    fin = m.f[full]
    count = len(m.v)

    def copy(idx, name):
        nonlocal count
        u, inv = np.unique(idx, return_inverse=True)
        v.append(m.v[u]); n.append(m.n[u]); ao.append(m.ao[u])
        part.append(np.full(len(u), PART[name]) if name else m.part[u])
        out = inv.reshape(idx.shape) + count
        count += len(u)
        return out

    if len(fin):
        faces.append(copy(fin, inside))
    T = m.f[split]
    if len(T):
        S = s[split]
        lone_in = S.sum(1) == 1
        tgt = np.where(lone_in[:, None], S, ~S)
        r = tgt.argmax(1)
        idx = (r[:, None] + np.arange(3)) % 3
        A, B, C = np.take_along_axis(T, idx, 1).T
        ta = (val[A] / (val[A] - val[B]))[:, None]
        tb = (val[A] / (val[A] - val[C]))[:, None]

        def at(X, Y, t):
            q = m.n[X] * (1 - t) + m.n[Y] * t
            q /= np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-9)
            return m.v[X] * (1 - t) + m.v[Y] * t, q, m.ao[X] * (1 - t[:, 0]) + m.ao[Y] * t[:, 0]
        P, Pn, Pa = at(A, B, ta)
        Q, Qn, Qa = at(A, C, tb)
        N = len(T)

        def emit(vs, tri, names):
            nonlocal count
            for w in vs:
                v.append(w[0]); n.append(w[1]); ao.append(w[2]); part.append(names)
            base = count + np.arange(N)
            for t in tri:
                faces.append(np.stack([base + N * i for i in t], 1))
            count += N * len(vs)
        inner = np.full(N, PART[inside])
        outer = m.part[A]
        get = lambda X: (m.v[X], m.n[X], m.ao[X])
        emit([get(A), (P, Pn, Pa), (Q, Qn, Qa)], [(0, 1, 2)], np.where(lone_in, inner, outer))
        emit([(P, Pn, Pa), get(B), get(C), (Q, Qn, Qa)], [(0, 1, 2), (0, 2, 3)], np.where(lone_in, outer, inner))
    out = Mesh(np.vstack(v), np.vstack(n), np.vstack(faces), np.concatenate(part), np.concatenate(ao))
    return out.only(np.ones(len(out.f), bool))


def sink(m, name, depth, to=None, shade_by=0.5):
    """Moves a part inwards, as for gaps, grilles and lamp housings."""
    s = m.part == PART[name]
    v = m.v.copy()
    v[s] -= m.n[s] * depth
    ao = m.ao.copy()
    ao[s] *= shade_by
    part = m.part.copy()
    if to:
        part[s] = PART[to]
    return Mesh(v, m.n, m.f, part, ao, m.uv)


def line_band(points, width):
    """Distance to an open polyline minus half the width, for panel gaps."""
    l = LineString(points)
    b = l.buffer(0.25)
    lo = np.array(b.bounds[:2]); hi = np.array(b.bounds[2:])
    cell = 0.004
    n = np.ceil((hi - lo) / cell).astype(int) + 1
    a, c = np.meshgrid(lo[0] + np.arange(n[0]) * cell, lo[1] + np.arange(n[1]) * cell, indexing='ij')
    p = np.array(points, float)
    d = np.full(a.shape, 9.0)
    for q, r in zip(p[:-1], p[1:]):
        e = r - q
        t = np.clip(((a - q[0]) * e[0] + (c - q[1]) * e[1]) / (e @ e + 1e-12), 0, 1)
        d = np.minimum(d, np.hypot(a - q[0] - t * e[0], c - q[1] - t * e[1]))
    d -= width / 2

    def f(u, w):
        q = np.array([(u - lo[0]) / cell, (w - lo[1]) / cell])
        return map_coordinates(d, q.reshape(2, -1), order=1, mode='constant', cval=1).reshape(np.shape(u))
    return f


def smooth_line(points, step=0.02):
    p = np.array(points, float)
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    return PchipInterpolator(s, p)(np.r_[np.arange(0, s[-1], step), s[-1]])


def lathe(profile, sides, part, axis_x=True, ao=1.0):
    """Turns (radius, offset along the axle) round the x axis, with creased edges."""
    p = np.array(profile, float)
    out = []
    a = np.linspace(0, 2 * np.pi, sides + 1)
    for i in range(len(p) - 1):
        (r0, x0), (r1, x1) = p[i], p[i + 1]
        t = np.array([x1 - x0, r1 - r0])
        l = np.hypot(*t)
        if l < 1e-6:
            continue
        nx, nr = -t[1] / l, t[0] / l
        ring = lambda r, x: np.stack([np.full(sides + 1, x), r * np.cos(a), r * np.sin(a)], 1)
        nn = np.stack([np.full(sides + 1, nx), nr * np.cos(a), nr * np.sin(a)], 1)
        v = np.vstack([ring(r0, x0), ring(r1, x1)])
        k = np.arange(sides)
        f = np.vstack([np.stack([k, k + sides + 1, k + 1], 1), np.stack([k + 1, k + sides + 1, k + sides + 2], 1)])
        m = Mesh(v, np.vstack([nn, nn]), f, np.full(len(v), PART[part]), np.full(len(v), ao))
        c = np.cross(v[f[0, 1]] - v[f[0, 0]], v[f[0, 2]] - v[f[0, 0]])
        if c @ nn[0] < 0:
            m.f = m.f[:, ::-1]
        out.append(m)
    return join(*out)


def slab(c, h, part, ao=1.0, bevel=0.0):
    """Box with optional bevelled edges, flat normals."""
    c, h = np.array(c, float), np.array(h, float)
    if bevel > 0:
        cell = max(min(h) / 2.2, 0.006)
        m = solid(lambda p: box(p, c, h, min(bevel, min(h) * 0.9)), c - h - 0.02, c + h + 0.02, cell, part, ao=False)
        m.ao[:] = ao
        return m
    v, n, f = [], [], []
    for d in range(3):
        for s in (-1, 1):
            u, w = [(1, 2), (2, 0), (0, 1)][d]
            q = np.zeros((4, 3))
            q[:, d] = s
            q[:, u] = [-1, 1, 1, -1]
            q[:, w] = [-1, -1, 1, 1]
            b = len(v) * 4
            v.append(c + q * h)
            nn = np.zeros((4, 3)); nn[:, d] = s
            n.append(nn)
            f += [[b, b + 1, b + 2], [b, b + 2, b + 3]] if s > 0 else [[b, b + 2, b + 1], [b, b + 3, b + 2]]
    return Mesh(np.vstack(v), np.vstack(n), f, np.full(24, PART[part]), np.full(24, ao))


def rod(a, b, r, part, sides=12, ao=1.0):
    a, b = np.array(a, float), np.array(b, float)
    d = (b - a) / np.linalg.norm(b - a)
    u = np.cross(d, [0, 1, 0] if abs(d[1]) < 0.9 else [1, 0, 0]); u /= np.linalg.norm(u)
    w = np.cross(d, u)
    t = np.linspace(0, 2 * np.pi, sides + 1)
    ring = np.outer(np.cos(t), u) + np.outer(np.sin(t), w)
    v = np.vstack([a + ring * r, b + ring * r])
    k = np.arange(sides)
    f = np.vstack([np.stack([k, k + 1, k + sides + 1], 1), np.stack([k + 1, k + sides + 2, k + sides + 1], 1)])
    m = Mesh(v, np.vstack([ring, ring]), f, np.full(len(v), PART[part]), np.full(len(v), ao))
    q = v[f[0]]
    if np.cross(q[1] - q[0], q[2] - q[0]) @ ring[0] < 0:
        m.f = m.f[:, ::-1]
    caps = []
    for c, s in ((a, -1), (b, 1)):
        vv = np.vstack([c, c + ring * r])
        ff = np.stack([np.zeros(sides, int), k + 1, k + 2], 1)
        if np.cross(vv[1] - vv[0], vv[2] - vv[0]) @ (d * s) < 0:
            ff = ff[:, ::-1]
        caps.append(Mesh(vv, np.tile(d * s, (len(vv), 1)), ff, np.full(len(vv), PART[part]), np.full(len(vv), ao)))
    return join(m, *caps)


def seam(points, normals, part='stitch', width=.0045):
    """Thin ribbon along a line on a surface; u counts metres, for the threads."""
    p, n = np.array(points, float), np.array(normals, float)
    t = np.gradient(p, axis=0)
    t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
    s = np.cross(n, t)
    s /= np.maximum(np.linalg.norm(s, axis=1, keepdims=True), 1e-9)
    u = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    q = p + n * .0012
    v = np.vstack([q - s * width / 2, q + s * width / 2])
    k, m = np.arange(len(p) - 1), len(p)
    f = np.vstack([np.stack([k, k + 1, k + m + 1], 1), np.stack([k, k + m + 1, k + m], 1)])
    c = np.cross(v[f[0, 1]] - v[f[0, 0]], v[f[0, 2]] - v[f[0, 0]])
    if c @ n[0] < 0:
        f = f[:, ::-1]
    return Mesh(v, np.vstack([n, n]), f, np.full(2 * m, PART[part]), np.ones(2 * m), np.vstack([np.stack([u, u * 0], 1), np.stack([u, u * 0 + 1], 1)]))


def quad(corners, part, uv=((0, 0), (1, 0), (1, 1), (0, 1))):
    """Flat panel with texture coordinates; corners anticlockwise seen from its face."""
    v = np.array(corners, float)
    n = np.cross(v[1] - v[0], v[2] - v[0]); n /= np.linalg.norm(n)
    return Mesh(v, np.tile(n, (4, 1)), [[0, 1, 2], [0, 2, 3]], np.full(4, PART[part]), np.ones(4), uv)


def find(f, start, direction, far=3.0):
    """Where a ray from outside meets the solid."""
    p = np.array(start, float); d = np.array(direction, float)
    t = 0.0
    for _ in range(200):
        s = float(f((p + d * t)[None])[0])
        if s < 0.0005 or t > far:
            break
        t += max(s * 0.8, 0.0008)
    return p + d * t

"""Builds every vehicle and writes the game's models: tools/vehicles/README.md says how to run it."""
import json, struct, sys
from pathlib import Path
import numpy as np
import pyfqmr
from scipy.spatial import cKDTree
import bodies, parts
from kit import *

OUT = Path(__file__).resolve().parents[2] / 'public/assets/vehicles'
SCALE = 1 / 5000


def simplify(m, share, floor=8, weld=False):
    """Fewer triangles, part by part, so that the edges between paint, glass and lamps stay put."""
    out = []
    for p in np.unique(m.part[m.f[:, 0]]):
        s = m.only(m.part[m.f[:, 0]] == p)
        key = np.round(s.v, 5)
        # Corners with two normals stay two points, or creases would be rounded off.
        if not weld:
            key = np.hstack([key, np.round(s.n * 1.5)])
        u, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        f = inv.reshape(-1)[s.f]
        f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
        v, n, ao, uv = s.v[first], s.n[first], s.ao[first], s.uv[first]
        want = max(floor, int(len(f) * share))
        if len(f) > want and len(f) > 24:
            q = pyfqmr.Simplify()
            q.setMesh(v, f)
            q.simplify_mesh(target_count=want, aggressiveness=3 if weld else 5, preserve_border=True, verbose=False)
            v2, f2, fn = q.getMesh()
            if len(f2):
                # Normals come back from the fine mesh, from the nearest point facing the same way.
                vn = np.zeros_like(v2)
                for k in range(3):
                    np.add.at(vn, f2[:, k], fn)
                vn /= np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-9)
                d, i = cKDTree(v).query(v2, k=min(6, len(v)))
                score = np.einsum('ijk,ik->ij', n[i], vn) - d * 20
                pick = i[np.arange(len(v2)), score.argmax(1)]
                v, f, n, ao, uv = v2, f2, n[pick], ao[pick], uv[pick]
        out.append(Mesh(v, n, f, np.full(len(v), p), ao, uv))
    return join(*out)


def to(m, count, weld=False):
    """Simplifies until about `count` triangles are left."""
    share = min(1, count / len(m.f))
    for _ in range(5):
        r = simplify(m, share, weld=weld)
        if len(r.f) <= count * 1.15 or share < .004:
            break
        share *= count / len(r.f)
    return r


def rough(m, count):
    """Distant version: one skin simplified as a whole, with each triangle coloured by what was there."""
    key = np.round(m.v, 4)
    u, inv = np.unique(key, axis=0, return_inverse=True)
    f = inv.reshape(-1)[m.f]
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    q = pyfqmr.Simplify()
    q.setMesh(u, f)
    q.simplify_mesh(target_count=count, aggressiveness=7, preserve_border=False, verbose=False)
    v, f, _ = q.getMesh()
    tree = cKDTree(m.v[m.f].mean(1))
    d, near = tree.query(v[f].mean(1))
    face = m.f[near]
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-9)
    dv, iv = cKDTree(m.v).query(v[f].reshape(-1, 3), k=6)
    flat = np.repeat(fn, 3, axis=0)
    score = np.einsum('ijk,ik->ij', m.n[iv], flat) - dv * 4
    pick = iv[np.arange(len(iv)), score.argmax(1)]
    return Mesh(v[f].reshape(-1, 3), m.n[pick], np.arange(len(f) * 3).reshape(-1, 3), np.repeat(m.part[face[:, 0]], 3), np.repeat(m.ao[face].mean(1), 3))


def disc(R, width, rim):
    w = width / 2
    return join(lathe([(R * rim, w), (R, w), (R, -w)], 9, 'rubber', ao=.7), lathe([(R * rim, w * .9), (0, w * .7)], 9, 'rim', ao=.8))


def glb(path, nodes, extras):
    buf, views, acc, meshes, gn = bytearray(), [], [], [], []

    def add(a, kind, comp, target, normalized=False, bounds=False):
        while len(buf) % 4:
            buf.append(0)
        raw = a.tobytes()
        view = dict(buffer=0, byteOffset=len(buf), byteLength=len(raw), target=target)
        if target == 34962:
            view['byteStride'] = a.strides[0]
        views.append(view)
        buf.extend(raw)
        d = dict(bufferView=len(views) - 1, componentType=comp, count=len(a), type=kind)
        if normalized:
            d['normalized'] = True
        if bounds:
            d['min'] = a[:, :3].min(0).tolist(); d['max'] = a[:, :3].max(0).tolist()
        acc.append(d)
        return len(acc) - 1
    total = {}
    for name, m, extra in nodes:
        pos = np.zeros((len(m.v), 4), np.int16)
        pos[:, :3] = np.clip(np.round(m.v / SCALE), -32767, 32767)
        nrm = np.zeros((len(m.v), 4), np.int8)
        nrm[:, :3] = np.round(m.n * 127)
        col = np.zeros((len(m.v), 4), np.uint8)
        col[:, 0] = m.part * 8
        col[:, 1] = np.round(np.clip(m.ao, 0, 1) * 255)
        col[:, 3] = 255
        at = dict(POSITION=add(pos, 'VEC3', 5122, 34962, bounds=True), NORMAL=add(nrm, 'VEC3', 5120, 34962, True),
                  COLOR_0=add(col, 'VEC4', 5121, 34962, True))
        if np.any(m.uv):
            at['TEXCOORD_0'] = add(m.uv.astype(np.float32), 'VEC2', 5126, 34962)
        wide = len(m.v) > 65535
        ix = add(m.f.astype(np.uint32 if wide else np.uint16).reshape(-1), 'SCALAR', 5125 if wide else 5123, 34963)
        meshes.append(dict(name=name, primitives=[dict(attributes=at, indices=ix)]))
        gn.append(dict(name=name, mesh=len(meshes) - 1, scale=[SCALE] * 3, extras=extra or {}))
        total[name] = len(m.f)
    while len(buf) % 4:
        buf.append(0)
    doc = dict(asset=dict(version='2.0', generator='PCM Racing tools/vehicles', copyright='PCM Racing project, original work'),
               extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'], scene=0,
               scenes=[dict(nodes=list(range(len(gn))), extras=extras)], nodes=gn, meshes=meshes, accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(buf))])
    j = json.dumps(doc, separators=(',', ':')).encode()
    j += b' ' * (-len(j) % 4)
    path.write_bytes(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(buf)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(buf), 0x004E4942) + bytes(buf))
    print(path.name, path.stat().st_size // 1024, 'kB', total, flush=True)


def car_wheel(s, detail):
    return bodies.wheel(s.R, s.tyre + (.045 if s.name == 'pickup' else 0), s.spokes, detail)


def facts(s):
    return dict(length=s.length, width=s.width, height=s.height, wheelRadius=s.R, axles=[s.front, s.rear], track=s.width / 2 - .115)


def far_car(s):
    r = bodies.build(s, .09, 2)
    lamps = []
    for poly, name, z in ((s.head, 'head', -1), (s.tail, 'tail', 1)):
        x, y = np.mean([p[0] for p in poly]), np.mean([p[1] for p in poly])
        for side in (1, -1):
            # Always there, because lamps are what one sees of distant cars at night.
            c = find(r['shell'], (side * x, y, z * (s.length / 2 + .4)), (0, 0, -z))
            lamps.append(slab(c, (.13, .05, .012), name))
    return join(rough(r['body'], 400), *lamps)


def traffic_car(s):
    r = bodies.build(s, .026)
    # Seen from outside through dark film, as most glass in Bangkok traffic is.
    body = join(r['body'].without('lens'), *[g.painted('chrome') for g in r['glasses']])
    body.uv[:] = 0
    w = car_wheel(s, 1)
    # Up close the glass is clear enough to show who drives.
    inside = parts.cabin(s, r)
    inside.uv = np.zeros((len(inside.v), 2))
    nodes0 = [('body-0', join(to(body.without('glass'), 24000, True), to(inside, 3400)), None), ('glass-0', to(body.having('glass'), 1500), None)]
    glb(OUT / f'{s.name}.glb', [*nodes0, ('body-1', to(bodies.build(s, .07, 1)['body'], 4600), None), ('body-2', far_car(s), None),
                                ('wheel-0', to(w, 2600), None), ('wheel-1', plain_wheel(s.R, s.tyre, .665), None), ('wheel-2', disc(s.R, s.tyre, .665), None)], {**facts(s), 'seat': [round(float(q), 3) for q in parts.seat_of(s)]})


def plain_wheel(R, width, rim):
    w = width / 2
    return join(lathe([(R * .9, -w), (R, -w * .7), (R, w * .7), (R * .9, w), (R * rim, w)], 14, 'rubber', ao=.85), lathe([(R * rim, w * .9), (0, w * .5)], 14, 'rim', ao=.8))


def big(name, make):
    b = make()
    w = lambda d, dbl: parts.steel_wheel(b['R'], b['tyre'], d, dbl)
    nodes = [('body-0', to(b['body'], 13000), None), ('body-1', to(make(.12, 1)['body'], 3600), None), ('body-2', to(make(.30, 2)['body'], 900), None),
             ('wheel-0', w(1, False), None), ('wheel-1', plain_wheel(b['R'], b['tyre'], .56), None),
             ('wheel-2', disc(b['R'], b['tyre'], .56), None), ('wheel-double-0', w(1, True), None), ('wheel-double-1', join(plain_wheel(b['R'], b['tyre'], .56), plain_wheel(b['R'], b['tyre'], .56).moved((-b['tyre'] - .06, 0, 0))), None)]
    glb(OUT / f'{name}.glb', nodes, dict(length=b['length'], width=b['width'], height=b['height'], wheelRadius=b['R'], axles=list(b['axles']), track=b['track'], doubleAxles=b['double']))


def hero():
    s = bodies.PICKUP
    r = bodies.build(s)
    i = parts.interior(s, r)
    m = r['body']
    c = m.v[m.f].mean(1)
    is_glass = m.part[m.f[:, 0]] == PART['glass']
    screen = is_glass & (c[:, 2] < -.2) & (np.abs(m.n[m.f[:, 0], 0]) < .6) & (m.n[m.f[:, 0], 2] < -.3)
    lens = m.part[m.f[:, 0]] == PART['lens']
    f = r['f']
    # Height of the windscreen over a flat plane, so that wiper blades can lie on it.
    grid = [[round(float(find(f, (x, y, -2.2), (0, 0, 1))[2]), 4) for x in np.linspace(-.75, .75, 21)] for y in np.linspace(1.18, 1.72, 13)]
    nodes = [
        ('body', to(m.only(~(is_glass | lens)), 42000), None), ('glass', to(m.only(is_glass & ~screen), 2500), None),
        ('windscreen', to(m.only(screen), 2500), dict(x=[-.75, .75], y=[1.18, 1.72], columns=21, rows=13, z=[a for row in grid for a in row],
         wipers=[dict(pivot=[.50, 1.222], length=.60, rest=176, sweep=[172, 92]), dict(pivot=[-.10, 1.222], length=.50, rest=176, sweep=[172, 84])])),
        ('lens', to(m.only(lens), 900), None), ('interior', to(i['interior'], 52000), None),
        ('steering-wheel', to(i['steering'], 6000), i['column']), ('display', i['display'], None), ('centre-display', i['centre'], None),
        ('mirror-right', r['glasses'][0], None), ('mirror-left', r['glasses'][1], None), ('mirror-inner', i['inner'], None),
        ('wheel', to(car_wheel(s, 1), 9000), None)]
    glb(OUT / 'pickup-hero.glb', nodes, {**facts(s), 'eye': i['eye']})


if __name__ == '__main__':
    only = sys.argv[1:]
    want = lambda n: not only or n in only
    for s in bodies.ALL:
        if want(s.name):
            traffic_car(s)
    if want('bus'):
        big('bus', parts.bus)
    if want('truck'):
        big('truck', parts.truck)
    if want('motorcycle'):
        m = parts.motorcycle()
        glb(OUT / 'motorcycle.glb', [('body-0', to(m, 6500), None), ('body-1', to(parts.motorcycle(.03, 1), 1800), None), ('body-2', rough(parts.motorcycle(.05, 2), 260), None)], dict(length=1.9, width=.7, height=1.2))
    if want('hero'):
        hero()

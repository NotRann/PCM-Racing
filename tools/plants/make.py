"""Original trees, palm, shrubs and grass, and the leaf pictures they carry.

Grown by rule from random numbers. The shapes are types (broad, round, slim, young), not species.
usage: python make.py   (numpy, scipy, pillow, and tools/vehicles/kit.py)
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools/vehicles'))
import export  # noqa: E402
from kit import Mesh, join  # noqa: E402

OUT = ROOT / 'public/assets/plants'
S = 512          # one of four fields of the picture
SS = 3           # drawn larger, then reduced
rng = np.random.default_rng(88)


def leaf(d, x, y, a, l, w, c, vein=True):
    """One leaf as a pointed oval with a lighter rib."""
    t = np.linspace(0, 1, 12)
    half = w * np.sin(np.pi * t ** .8) ** .9
    ca, sa = np.cos(a), np.sin(a)
    left = [(x + ca * l * u - sa * h, y + sa * l * u + ca * h) for u, h in zip(t, half)]
    right = [(x + ca * l * u + sa * h, y + sa * l * u - ca * h) for u, h in zip(t, half)]
    d.polygon(left + right[::-1], fill=c + (255,))
    dark = tuple(int(v * .82) for v in c)
    d.polygon(right + [(x + ca * l, y + sa * l), (x, y)], fill=dark + (255,))
    if vein:
        d.line([(x, y), (x + ca * l * .95, y + sa * l * .95)], fill=tuple(min(255, int(v * 1.25)) for v in c) + (255,), width=max(1, SS // 2))


def green(base, spread=.18):
    v = 1 + rng.normal(0, spread)
    warm = rng.normal(0, .07)
    return tuple(int(np.clip(q * v * (1 + warm * k), 6, 250)) for q, k in zip(base, (1.4, .3, -1.2)))


def spray(kind):
    """A bough with its twigs, seen flat; it hangs from the lower middle upwards."""
    n = S * SS
    im = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    base = {'broad': (74, 98, 38), 'round': (56, 86, 34), 'clump': (62, 90, 36)}[kind]
    stems = []
    if kind == 'clump':
        for _ in range(74):
            a = rng.uniform(0, 2 * np.pi); r = n * .36 * rng.random() ** .6
            stems.append((n / 2 + np.cos(a) * r, n / 2 + np.sin(a) * r, rng.uniform(0, 6.28), n * .13))
    else:
        def twig(x, y, a, l, depth):
            q = (x + np.cos(a) * l, y + np.sin(a) * l)
            d.line([(x, y), q], fill=(66, 54, 38, 255), width=max(2, int(SS * (3.2 - depth))))
            stems.append((x, y, a, l))
            if depth < 2:
                for k in np.linspace(.25, .95, 5 if depth == 0 else 3):
                    for s in (-1, 1):
                        if rng.random() < .88:
                            twig(x + np.cos(a) * l * k, y + np.sin(a) * l * k, a + s * rng.uniform(.5, 1.0), l * rng.uniform(.34, .5) * (1.15 - k * .45), depth + 1)
        twig(n * .5, n * .97, -np.pi / 2 + rng.normal(0, .05), n * (.8 if kind == 'broad' else .62), 0)
    order = rng.permutation(len(stems))
    for i in order:
        x, y, a, l = stems[i]
        count = {'broad': 15, 'round': 8, 'clump': 11}[kind]
        size = n * {'broad': .036, 'round': .066, 'clump': .06}[kind]
        for k in np.linspace(.12, 1, count):
            for s in (-1, 1):
                if rng.random() < .12:
                    continue
                shade = .62 + .5 * rng.random()
                c = tuple(int(v * shade) for v in green(base))
                leaf(d, x + np.cos(a) * l * k, y + np.sin(a) * l * k, a + s * rng.uniform(.6, 1.25), size * rng.uniform(.7, 1.2), size * {'broad': .22, 'round': .2, 'clump': .22}[kind], c)
    return im.resize((S, S), Image.LANCZOS)


def tuft(kind):
    """One of four plants that come up on their own: tall, short, broad-leaved, gone to seed."""
    n = S * SS
    im = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if kind == 'weed':
        for _ in range(11):
            x, a, h = n / 2 + rng.normal(0, n * .09), rng.normal(0, .42), n * rng.uniform(.35, .8)
            t = np.linspace(0, 1, 9)
            px, py = x + np.sin(a) * h * t, n - np.cos(a) * h * t
            d.line(list(zip(px, py)), fill=(78, 84, 44, 255), width=3 * SS)
            for k in range(1, 9):
                for s in (-1, 1):
                    l = n * rng.uniform(.07, .13) * (1.25 - k / 11)
                    leaf(d, px[k], py[k], -np.pi / 2 + a + s * rng.uniform(.7, 1.3), l, l * .22, green((70, 104, 40), .2))
        return im.resize((S, S), Image.LANCZOS)
    count, tall, thin, dry = {'tall': (150, .93, 1, .2), 'short': (230, .5, .8, .12), 'seed': (95, .98, .8, .75)}[kind]
    for i in range(count):
        x = n / 2 + rng.normal(0, n * (.15 if kind != 'short' else .19))
        h = n * tall * rng.uniform(.33, 1)
        bend = rng.normal(0, .34)
        w = n * rng.uniform(.004, .009) * thin
        c = green((150, 134, 78) if rng.random() < dry else (96, 112, 46), .22)
        t = np.linspace(0, 1, 9)
        px = x + bend * h * t ** 2
        py = n - h * t * (1 - .12 * abs(bend) * t)
        d.polygon([(a - w * (1 - u), b) for a, b, u in zip(px, py, t)] + [(a + w * (1 - u), b) for a, b, u in zip(px, py, t)][::-1], fill=c + (255,))
        if kind == 'seed' and i % 4 == 0:
            for k in np.linspace(.72, 1, 12):
                j = min(int(k * 8), 7); q = k * 8 - j
                ex, ey = px[j] + (px[j + 1] - px[j]) * q, py[j] + (py[j + 1] - py[j]) * q
                d.ellipse([ex - n * .008, ey - n * .010, ex + n * .008, ey + n * .010], fill=green((168, 142, 92), .15) + (255,))
    return im.resize((S, S), Image.LANCZOS)


def frond():
    """Half-width of a palm leaf: rib along the picture's length, leaflets to both sides."""
    n = S * SS
    im = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for k in np.linspace(.02, .985, 74):
        y = n * (1 - k)
        l = n * .47 * np.sin(np.pi * (k * .86 + .1)) ** .55
        for s in (-1, 1):
            c = green((70, 98, 40), .13)
            a = -np.pi / 2 + s * rng.uniform(.95, 1.15)
            leaf(d, n / 2, y, a, l, n * .0072, c, False)
    d.line([(n / 2, n), (n / 2, 0)], fill=(128, 124, 70, 255), width=5 * SS)
    return im.resize((S, S), Image.LANCZOS)


def bled(im):
    """Spreads leaf colours into the clear parts, so that small versions have no dark edges."""
    a = np.asarray(im).astype(float)
    rgb, al = a[..., :3], a[..., 3:] / 255
    acc, w = rgb * al, al.copy()
    for r in (2, 5, 12, 30, 80):
        p = Image.fromarray(np.uint8(np.clip(acc, 0, 255))).filter(ImageFilter.GaussianBlur(r))
        q = Image.fromarray(np.uint8(np.clip(w[..., 0] * 255, 0, 255))).filter(ImageFilter.GaussianBlur(r))
        b = np.asarray(q).astype(float)[..., None] / 255
        fill = np.asarray(p) / np.maximum(b, .02)
        take = (w < .5) & (b > .03)
        acc = np.where(take, fill, acc)
        w = np.where(take, 1, w)
    out = np.where(al > .5, rgb, acc)
    return Image.fromarray(np.uint8(np.clip(np.concatenate([out, al * 255], -1), 0, 255)), 'RGBA')


def picture():
    # Fields: broad | round over clump | frond; small plants have a file of their own.
    sheet = Image.new('RGBA', (2 * S, 2 * S))
    for i, f in enumerate((spray('broad'), spray('round'), spray('clump'), frond())):
        sheet.paste(bled(f), ((i % 2) * S, (i // 2) * S))
    sheet.save(OUT / 'leaves.webp', quality=88, method=6, exact=True)
    low = Image.new('RGBA', (2 * S, 2 * S))
    for i, k in enumerate(('tall', 'short', 'weed', 'seed')):
        low.paste(bled(tuft(k)), ((i % 2) * S, (i // 2) * S))
    low.save(OUT / 'grass.webp', quality=86, method=6, exact=True)


FIELD = {'broad': (0, .5), 'round': (.5, .5), 'clump': (0, 0), 'frond': (.5, 0)}


FOLD = 1


def card(at, up, side, w, h, field, centre, crown, ao):
    u, v = FIELD[field]
    e = .006
    p = np.array([at - side * w / 2, at + side * w / 2, at + side * w / 2 + up * h, at - side * w / 2 + up * h])
    # Light falls on a crown as on a ball, not as on a pile of paper.
    n = (p - centre) / crown
    n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
    n[:, 1] += .25
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    uv = [(u + e, v + e), (u + .5 - e, v + e), (u + .5 - e, v + .5 - e), (u + e, v + .5 - e)]
    # A spray is never flat: it folds along its rib and hangs at the tip.
    face = np.cross(side, up)
    mid = (p[0] + p[1]) / 2, (p[2] + p[3]) / 2
    m = np.array([mid[0] + face * w * .10, mid[1] - face * w * .05]) if FOLD else np.array(mid)
    p = p + (face * w * -.07 if FOLD else 0)
    p[2:] = p[2:] - np.array([0, h * .10, 0]) * FOLD
    nm = np.array([(n[0] + n[1]) / 2, (n[2] + n[3]) / 2]); nm /= np.linalg.norm(nm, axis=1, keepdims=True)
    um = [(u + .25, v + e), (u + .25, v + .5 - e)]
    return np.vstack([p, m]), np.vstack([n, nm]), uv + um, ao


def cards(list_):
    k = len(list_)
    # Corners 0 to 3 anticlockwise from below, 4 and 5 on the rib.
    f = np.concatenate([[[6 * i, 6 * i + 4, 6 * i + 5], [6 * i, 6 * i + 5, 6 * i + 3], [6 * i + 4, 6 * i + 1, 6 * i + 2], [6 * i + 4, 6 * i + 2, 6 * i + 5]] for i in range(k)])
    return Mesh(np.vstack([c[0] for c in list_]), np.vstack([c[1] for c in list_]), f, np.zeros(6 * k, int),
                np.concatenate([np.r_[np.broadcast_to(c[3], 4), np.full(2, np.mean(c[3]))] for c in list_]), np.vstack([c[2] for c in list_]))


def tube(points, radii, sides):
    points = np.array(points)
    a = np.linspace(0, 2 * np.pi, sides + 1)
    v, n = [], []
    for i, (p, r) in enumerate(zip(points, radii)):
        t = points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]
        t /= np.linalg.norm(t)
        x = np.cross(t, [0, 0, 1] if abs(t[2]) < .9 else [1, 0, 0]); x /= np.linalg.norm(x)
        y = np.cross(t, x)
        ring = np.outer(np.cos(a), x) + np.outer(np.sin(a), y)
        v.append(p + ring * r); n.append(ring)
    f = []
    for i in range(len(points) - 1):
        for k in range(sides):
            q = i * (sides + 1) + k
            f += [[q, q + 1, q + sides + 2], [q, q + sides + 2, q + sides + 1]]
    v, n, f = np.vstack(v), np.vstack(n), np.array(f)
    c = np.cross(v[f[0, 1]] - v[f[0, 0]], v[f[0, 2]] - v[f[0, 0]])
    if c @ n[f[0, 0]] < 0:
        f = f[:, ::-1]
    return Mesh(v, n, f, np.ones(len(v), int), np.clip(.55 + v[:, 1] * .08, .5, .85), np.stack([np.tile(a, len(points)), v[:, 1]], 1))


def grow(spec):
    """Boughs as (points, radii, depth), and the places where leaves sit."""
    g = np.random.default_rng(spec['seed'])
    boughs, tips = [], []

    def branch(p, d, l, r, depth):
        pts, rad = [p], [r]
        steps = 5 if depth == 0 else 4
        for i in range(steps):
            d = d + g.normal(0, spec['bend'], 3) + np.array([0, spec['rise'] * (depth > 0), 0])
            d /= np.linalg.norm(d)
            p = p + d * l / steps
            pts.append(p); rad.append(max(.012, r * (1 - (i + 1) / steps * (.42 if depth == 0 else .7))))
        boughs.append((pts, rad, depth))
        if depth >= spec['depth']:
            tips.extend((pts[i], d) for i in (2, 3, 4))
            return
        for k in range(spec['split'][depth]):
            t = g.uniform(*spec['from'][min(depth, 1)])
            i = min(int(t * steps), steps - 1)
            q = pts[i] + (pts[i + 1] - pts[i]) * (t * steps - i)
            az = 2 * np.pi * (k + g.uniform(-.25, .25)) / spec['split'][depth] + depth * 1.3
            tilt = spec['tilt'][min(depth, 1)] * g.uniform(.8, 1.2)
            x = np.cross(d, [0, 0, 1] if abs(d[2]) < .9 else [1, 0, 0]); x /= np.linalg.norm(x)
            y = np.cross(d, x)
            e = d * np.cos(tilt) + (x * np.cos(az) + y * np.sin(az)) * np.sin(tilt)
            branch(q, e, l * spec['shrink'][min(depth, 1)] * g.uniform(.8, 1.15), r * .52, depth + 1)
    branch(np.zeros(3), np.array([g.normal(0, .05), 1., g.normal(0, .05)]), spec['trunk'], spec['radius'], 0)
    return boughs, tips, g


def tree(spec):
    boughs, tips, g = grow(spec)
    at = np.array([t[0] for t in tips])
    centre = (at.min(0) + at.max(0)) / 2
    crown = np.maximum((at.max(0) - at.min(0)) / 2, .4)
    near, far = [], []
    top = at[:, 1].max()

    def leaves(p, d, size, field, out):
        d = d + g.normal(0, .55, 3) + [0, spec['droop'], 0]
        d /= np.linalg.norm(d)
        s = np.cross(d, g.normal(0, 1, 3)); s /= np.linalg.norm(s)
        r = np.linalg.norm((p - centre) / crown)
        ao = np.clip(.38 + .5 * r + .22 * (p[1] - centre[1]) / crown[1], .28, 1)
        out.append(card(p - d * size * .12, d, s, size, size, field, centre, crown, ao))
    for p, d in tips:
        for _ in range(spec['cards']):
            leaves(p + g.normal(0, spec['card'] * .22, 3), d, spec['card'] * g.uniform(.8, 1.2), spec['field'], near)
    pick = g.permutation(len(tips))[:spec['far']]
    for i in pick:
        leaves(tips[i][0], tips[i][1], spec['card'] * spec['grow'], 'clump', far)
    # Twigs are thinner than a pixel most of the time, so they get few points.
    wood = join(*[tube(p if k < 2 else p[::2] if k == 2 else [p[0], p[-1]], r if k < 2 else r[::2] if k == 2 else [r[0], r[-1]], 7 if k == 0 else 4 if k == 1 else 3) for p, r, k in boughs])
    trunk = join(*[tube(p[::2] if len(p) > 4 else p, r[::2] if len(r) > 4 else r, 4) for p, r, k in boughs if k < 2][:5])
    return [('trunk-0', wood, None), ('leaves-0', cards(near), None), ('trunk-1', trunk, None), ('leaves-1', cards(far), None)], dict(height=float(top + .5), spread=float(crown[0] * 2))


def palm():
    g = np.random.default_rng(5)
    path = [np.array([.45 * (h / 8) ** 2, h, .1 * np.sin(h)]) for h in np.linspace(0, 8.2, 9)]
    radii = np.linspace(.17, .10, 9); radii[0] = .24
    top = path[-1]
    levels = []
    for count, seg in ((19, 6), (10, 3)):
        p_, n_, t_, f_, a_ = [], [], [], [], []
        base = 0
        for i in range(count):
            az = i * 2.399
            tilt = .15 + 1.25 * (i / count)
            l = 3.1 * g.uniform(.85, 1.1)
            w = .95 if count > 12 else 1.3
            out = np.array([np.cos(az), 0, np.sin(az)]); side = np.array([-np.sin(az), 0, np.cos(az)])
            for k in range(seg + 1):
                u = k / seg
                a = tilt + 1.15 * u ** 1.4
                r = l * u
                q = top + out * (r * np.sin(tilt + .5 * u)) + np.array([0, r * np.cos(a) * .9, 0])
                sag = np.array([0, -.16 * w, 0])
                for s in (-1, 1):
                    p_.append(q + side * s * w / 2 + sag); n_.append(np.array([out[0] * .35, .9, out[2] * .35])); t_.append((.75 + s * .244, .006 + u * .488)); a_.append(.6 + .4 * u)
                p_.append(q); n_.append(np.array([out[0] * .3, .95, out[2] * .3])); t_.append((.75, .006 + u * .488)); a_.append(.55 + .4 * u)
                if k < seg:
                    b = base + k * 3
                    f_ += [[b, b + 2, b + 5], [b, b + 5, b + 3], [b + 2, b + 1, b + 4], [b + 2, b + 4, b + 5]]
            base += 3 * (seg + 1)
        n_ = np.array(n_); n_ /= np.linalg.norm(n_, axis=1, keepdims=True)
        levels.append(Mesh(np.array(p_), n_, f_, np.zeros(len(p_), int), np.array(a_), np.array(t_)))
    return [('trunk-0', tube(path, radii, 9), None), ('leaves-0', levels[0], None), ('trunk-1', tube(path[::4], radii[::4], 4), None), ('leaves-1', levels[1], None)], dict(height=9.5, spread=5.5)


def shrub(seed, w, h):
    g = np.random.default_rng(seed)
    c = np.array([0, h * .45, 0]); r = np.array([w / 2, h * .55, w / 2])
    out = []
    for count, size in ((46, .62), (9, 1.15)):
        l = []
        for _ in range(count):
            q = g.normal(0, 1, 3); q /= np.linalg.norm(q); q[1] = abs(q[1]) * 1.1 - .12
            p = c + q * r * g.uniform(.5, .92)
            d = q + g.normal(0, .5, 3); d /= np.linalg.norm(d)
            s = np.cross(d, g.normal(0, 1, 3)); s /= np.linalg.norm(s)
            l.append(card(p - d * size * .4, d, s, size, size, 'round' if count > 20 else 'clump', c, r, np.clip(.4 + .6 * p[1] / h, .35, 1)))
        out.append(cards(l))
    return [('leaves-0', out[0], None), ('leaves-1', out[1], None)], dict(height=h, spread=w)


SHAPES = {
    'tree-broad': dict(seed=3, trunk=3.6, radius=.30, bend=.10, rise=.10, depth=3, split=(6, 4, 3), tilt=(1.02, .72), shrink=(1.15, .56), **{'from': ((.62, 1), (.35, 1))}, droop=.05, card=1.12, cards=4, field='broad', far=70, grow=2.0),
    'tree-round': dict(seed=9, trunk=3.0, radius=.19, bend=.09, rise=.16, depth=3, split=(6, 4, 3), tilt=(.78, .75), shrink=(.78, .58), **{'from': ((.5, 1), (.3, 1))}, droop=-.05, card=.86, cards=4, field='round', far=52, grow=2.0),
    'tree-slim': dict(seed=14, trunk=9.5, radius=.13, bend=.02, rise=-.10, depth=1, split=(46,), tilt=(1.25, .8), shrink=(.115, .5), **{'from': ((.12, 1), (.3, 1))}, droop=-.75, card=.85, cards=3, field='round', far=44, grow=1.7),
    'tree-wide': dict(seed=33, trunk=2.7, radius=.36, bend=.11, rise=.02, depth=3, split=(7, 4, 3), tilt=(1.18, .62), shrink=(1.75, .52), **{'from': ((.72, 1), (.4, 1))}, droop=.02, card=1.2, cards=4, field='broad', far=84, grow=2.1),
    'tree-dense': dict(seed=47, trunk=2.2, radius=.17, bend=.07, rise=.10, depth=3, split=(8, 4, 3), tilt=(.92, .8), shrink=(.86, .56), **{'from': ((.42, 1), (.25, 1))}, droop=-.15, card=.8, cards=4, field='clump', far=60, grow=1.9),
    'tree-young': dict(seed=21, trunk=2.4, radius=.07, bend=.10, rise=.14, depth=2, split=(6, 4), tilt=(.7, .75), shrink=(.72, .6), **{'from': ((.45, 1), (.3, 1))}, droop=0, card=.85, cards=4, field='round', far=22, grow=1.8),
}

if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    picture()
    for name, spec in SHAPES.items():
        export.glb(OUT / f'{name}.glb', *tree(spec))
    export.glb(OUT / 'palm.glb', *palm())
    export.glb(OUT / 'shrub.glb', *shrub(4, 1.9, 1.35))

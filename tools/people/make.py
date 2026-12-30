"""Original people for PCM Racing: walkers, drivers and riders, with their movements.

Everything is worked out from joints: a body is a set of smooth solids around a skeleton, so that a
seated driver is modelled sitting and not bent from a standing figure. Nothing is scanned, traced or
taken from another work, and nobody in particular is shown.
usage: python make.py [preview]   (numpy, scipy, scikit-image, pyfqmr, and tools/vehicles/kit.py)
"""
import json
import sys
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools/vehicles'))
import export  # noqa: E402
from kit import Mesh, box, capsule, gradient, join, smax, smin  # noqa: E402
import pyfqmr  # noqa: E402
from scipy.spatial import cKDTree  # noqa: E402
from skimage.measure import marching_cubes  # noqa: E402

OUT = ROOT / 'public/assets/people'
# Order known to src/rendering/people.ts.
LOOK = ['skin', 'hair', 'shirt', 'trousers', 'shoes', 'extra', 'visor', 'eyes', 'sole']
BONES = ['pelvis', 'chest', 'head', 'armL', 'armR', 'foreL', 'foreR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR']
S = (-1, 1)


def turn(axis, deg):
    a = np.radians(deg); c, s = np.cos(a), np.sin(a)
    return np.array({'x': [[1, 0, 0], [0, c, -s], [0, s, c]], 'y': [[c, 0, s], [0, 1, 0], [-s, 0, c]], 'z': [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[axis])


def unit(v):
    return v / max(np.linalg.norm(v), 1e-9)


def align(a, b):
    """Shortest turn that takes direction a to direction b."""
    a, b = unit(a), unit(b)
    v, c = np.cross(a, b), a @ b
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c) if c > -.9999 else turn('x', 180)


def bend(a, b, l1, l2, pole):
    """Middle joint of two bones between a and b, bent towards `pole`."""
    d = b - a
    n = np.linalg.norm(d)
    reach = min(n, (l1 + l2) * .999)
    d = d / max(n, 1e-9)
    x = (l1 ** 2 - l2 ** 2 + reach ** 2) / (2 * reach)
    h = np.sqrt(max(l1 ** 2 - x ** 2, 0))
    p = pole - d * (pole @ d)
    return a + d * x + unit(p) * h, a + d * reach


# Sizes of an adult of 1.68 m, standing with the arms a little away from the body; the nose is towards -z.
L = dict(arm=.275, fore=.245, hand=.16, thigh=.405, shin=.40)
HIP, SHOULDER = .088, .172
REST = dict(pelvis=np.array([0, .925, .0]), waist=np.array([0, 1.04, 0]), neck=np.array([0, 1.425, .012]), skull=np.array([0, 1.53, -.004]))


def skeleton(pelvis=None, Rp=np.eye(3), Rc=np.eye(3), Rh=np.eye(3), wrists=None, ankles=None, elbow=None, knee=None, feet=None, hands=None, arms=None, legs=None):
    """Joints and frames from the turn of pelvis, chest and head and from where hands and feet are."""
    p = REST['pelvis'] if pelvis is None else np.array(pelvis, float)
    J = dict(pelvis=p, Rp=Rp, Rc=Rc, Rh=Rh)
    J['waist'] = p + Rp @ (REST['waist'] - REST['pelvis'])
    J['neck'] = J['waist'] + Rc @ (REST['neck'] - REST['waist'])
    J['skull'] = J['neck'] + Rh @ (REST['skull'] - REST['neck'])
    for i, s in enumerate(S):
        J['sh', i] = J['waist'] + Rc @ (np.array([s * SHOULDER, 1.372, .010]) - REST['waist'])
        J['hip', i] = p + Rp @ np.array([s * HIP, -.035, 0])
        if wrists is not None:
            e, w = bend(J['sh', i], np.array(wrists[i], float), L['arm'], L['fore'], np.array(elbow[i], float))
        else:
            a, b = arms[i]
            e = J['sh', i] + unit(np.array(a, float)) * L['arm']
            w = e + unit(np.array(b, float)) * L['fore']
        J['el', i], J['wr', i] = e, w
        J['hd', i] = unit(np.array(hands[i], float)) if hands is not None else unit(w - e)
        if ankles is not None:
            k, a = bend(J['hip', i], np.array(ankles[i], float), L['thigh'], L['shin'], np.array(knee[i], float))
        else:
            c, d = legs[i]
            k = J['hip', i] + unit(np.array(c, float)) * L['thigh']
            a = k + unit(np.array(d, float)) * L['shin']
        J['kn', i], J['an', i] = k, a
        J['ft', i] = unit(np.array(feet[i], float)) if feet is not None else np.array([0, 0, -1.])
    return J


def standing():
    return skeleton(arms=[((s * .52, -1, .02), (s * .42, -1, -.10)) for s in S], legs=[((s * .06, -1, -.01), (s * .03, -1, .035)) for s in S])


def cone(p, a, b, r0, r1):
    d = b - a
    t = np.clip(((p - a) @ d) / (d @ d), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * d, axis=-1) - (r0 + (r1 - r0) * t)


def egg(q, r):
    r = np.array(r)
    k = np.linalg.norm(q / r, axis=-1)
    g = np.linalg.norm(q / r ** 2, axis=-1)
    return k * (k - 1) / np.maximum(g, 1e-6)


def body(J, v):
    """Solids of one person: name of the surface -> distance function."""
    g = v.get('girth', 1.0)
    fem = v.get('woman', False)
    ch = lambda p: (p - J['waist']) @ J['Rc'] + REST['waist'] - np.array([0, 1.04, 0])
    pe = lambda p: (p - J['pelvis']) @ J['Rp']
    hd = lambda p: (p - J['skull']) @ J['Rh']

    def torso(p):
        c = ch(p); q = pe(p)
        ribs = egg(c - [0, .205, .004], (.150 * g, .215, .098 * g))
        yoke = capsule(c, (-.128 + .018 * fem, .335, .010), (.128 - .018 * fem, .335, .010), .052 - .006 * fem)
        f = smin(ribs, yoke, .09)
        if fem:
            for s in S:
                f = smin(f, np.linalg.norm(c - [s * .062, .20, -.070], axis=-1) - .056, .05)
        belly = egg(c - [0, .03, -.012 * g ** 3], (.128 * g ** 1.3 if not fem else .118 * g, .15, .092 * g ** 1.6))
        f = smin(f, belly, .08)
        return smin(f, egg(q - [0, .01, .006], ((.150 if fem else .142) * g, .115, .108 * g)), .07)

    def hips(p):
        q = pe(p)
        f = egg(q - [0, -.01, .008], ((.158 if fem else .148) * g, .125, .114 * g))
        for s in S:
            f = smin(f, np.linalg.norm(q - [s * .062, -.045, .050], axis=-1) - .078 * g, .05)
        return f

    def shirt(p):
        f = torso(p) - .012
        # The hem hangs over the belt.
        c = ch(p); q = pe(p)
        seat = hips(p)
        for i in range(2):
            seat = smin(seat, cone(p, J['hip', i], J['kn', i], .086 * g ** .7, .060), .05)
        f = smin(f, smax(seat - .014, q[..., 1] - .05, .015), .03)
        f = smax(f, -v.get('hem', .06) - q[..., 1] + .010 * np.sin(p[..., 0] * 31), .008)
        f = smax(f, np.linalg.norm(c - [0, .44, -.012], axis=-1) * -1 + .070, .02)
        for i in range(2):
            a, b, w = J['sh', i], J['el', i], J['wr', i]
            if v.get('long'):
                s = smin(cone(p, a, b, (.054 if fem else .062) * g, .047 if fem else .050), cone(p, b, b + (w - b) * .94, .050, .037), .03)
            else:
                e = a + (b - a) * v.get('sleeve', .62)
                s = smax(cone(p, a, e, (.054 if fem else .062) * g, (.050 if fem else .058) * g), ((p - e) @ unit(b - a)), .012)
            f = smin(f, s, .045)
        # Folds, so that cloth does not look like a balloon.
        return f + .0035 * np.sin(c[..., 1] * 46 + c[..., 0] * 21 + 3 * np.sin(c[..., 0] * 17)) * np.clip(1 - np.abs(c[..., 1] - .05) / .2, 0, 1)

    def trousers(p):
        f = hips(p) - .004
        f = smax(f, pe(p)[..., 1] - .085, .01)
        for i in range(2):
            h, k, a = J['hip', i], J['kn', i], J['an', i]
            wide = v.get('wide', 1.0)
            t = cone(p, h, k, .086 * g ** .7, .060 * wide)
            if v.get('shorts'):
                e = h + (k - h) * .92
                t = smax(cone(p, h, e, .088 * g ** .7, .074), (p - e) @ unit(k - h), .012)
            else:
                e = k + (a - k) * .97
                t = smin(t, smax(cone(p, k, e, .059 * wide, .050 * wide), (p - e) @ unit(a - k), .01), .03)
                calf = k + (a - k) * .3 + np.array([0, 0, .012])
                t = smin(t, np.linalg.norm(p - calf, axis=-1) - .052 * wide, .03)
            f = smin(f, t, .05)
        low = p[..., 1]
        return f + .0022 * np.sin(low * 38 + 2.2 * np.sin(low * 23 + p[..., 0] * 9) + p[..., 0] * 40) * np.clip(1.3 - low * 1.3, .15, 1)

    def limbs(p):
        c = ch(p)
        f = capsule(p, J['neck'] - J['Rc'] @ np.array([0, .035, -.004]), J['skull'] + J['Rh'] @ np.array([0, -.035, .012]), .050 if not fem else .043)
        for i, s in enumerate(S):
            a, b, w, h = J['sh', i], J['el', i], J['wr', i], J['hd', i]
            k = .88 if fem else 1
            arm = cone(p, a, b, .046 * k, .037 * k)
            up = b + (w - b) * .28
            arm = smin(arm, smin(cone(p, b, w, .036 * k, .024 * k), np.linalg.norm(p - up, axis=-1) - .039 * k, .03), .02)
            # Palm and fingers; a fist closes round a wheel or a grip.
            side = np.cross(h, J['Rc'] @ np.array([0, 0, 1.])); side = unit(side) if np.linalg.norm(side) > .1 else np.array([1., 0, 0])
            flat = unit(np.cross(side, h))
            q = np.stack([(p - w) @ side, (p - w) @ h, (p - w) @ flat], -1)
            if v.get('fist'):
                hand = box(q, (0, .050, 0), (.037, .040, .026), .022)
                hand = smin(hand, capsule(q, (s * -.030, .03, .018), (s * -.012, .062, .034), .011), .012)
            else:
                hand = box(q, (0, .042, 0), (.036 * k, .042, .014), .012)
                bent = q - np.stack([np.zeros_like(q[..., 0]), np.zeros_like(q[..., 0]), .9 * np.clip(q[..., 1] - .08, 0, 1) ** 1.3], -1)
                for x, l in ((-.027, .066), (-.009, .076), (.009, .072), (.027, .056)):
                    hand = smin(hand, capsule(bent, (x * k, .075, 0), (x * k * .85, .085 + l, 0), .0085 * k), .007)
                hand = smin(hand, capsule(q, (s * -.030, .02, .004), (s * -.050, .072, .016), .010), .012)
            f = np.minimum(f, smin(arm, hand, .02))
            if v.get('shorts'):
                kn, an = J['kn', i], J['an', i]
                leg = smin(cone(p, J['hip', i], kn, .07, .05), cone(p, kn, an, .049, .034), .02)
                leg = smin(leg, np.linalg.norm(p - (kn + (an - kn) * .28 + [0, 0, .014]), axis=-1) - .050, .03)
                f = np.minimum(f, leg)
        return f

    def head(p):
        q = hd(p)
        a = np.abs(q[..., 0])
        w = .93 if fem else 1
        f = egg(q - [0, .035, .010], (.074, .092, .094))
        f = smin(f, egg(q - [0, -.040, -.022], (.054 * w, .062, .066)), .05)
        # Jaw, chin, brow, nose, lips, ears, and hollows for the eyes.
        f = smin(f, np.linalg.norm(q - [0, -.083, -.062], axis=-1) - .019 * w, .035)
        m = np.stack([a, q[..., 1], q[..., 2]], -1)
        f = smin(f, capsule(m, (.012, .026, -.081), (.046, .024, -.066), .007), .016)
        f = smax(f, -(np.linalg.norm(m - [.031, .004, -.092], axis=-1) - .015), .018)
        f = smin(f, cone(q, np.array([0, .010, -.084]), np.array([0, -.026, -.098]), .007, .0115), .012)
        f = smin(f, np.linalg.norm(m - [.011, -.029, -.088], axis=-1) - .0075, .008)
        lip = np.stack([q[..., 0] * .42, q[..., 1], q[..., 2]], -1)
        f = smin(f, np.minimum(np.linalg.norm(lip - [0, -.050, -.083], axis=-1), np.linalg.norm(lip - [0, -.0595, -.0815], axis=-1)) - .0058, .006)
        ear = np.stack([(m[..., 0] - .074) * 2.6, (q[..., 1] + .002), (q[..., 2] - .012) * 1.5], -1)
        return smin(f, np.linalg.norm(ear, axis=-1) - .027, .008)

    def skin(p):
        return smin(limbs(p), head(p), .022)

    def eyes(p):
        q = hd(p)
        m = np.stack([np.abs(q[..., 0]), q[..., 1], q[..., 2]], -1)
        f = np.linalg.norm((m - [.031, .0035, -.0755]) / [1.25, .55, 1], axis=-1) - .0105
        return np.minimum(f, capsule(m, (.018, .0225, -.0865), (.044, .0215, -.0735), .0026))

    def hair(p):
        q = hd(p)
        thick = v.get('hair', .010)
        f = egg(q - [0, .038, .012], (.076 + thick, .094 + thick, .096 + thick))
        # Hairline: high at the brow, in front of the ears, low at the neck.
        line = np.minimum(np.where(q[..., 2] < -.02, q[..., 1] - .058 - .35 * (q[..., 2] + .09), 9), np.where(q[..., 2] >= -.02, q[..., 1] - (.030 - (q[..., 2] + .02) * 1.0), 9))
        f = smax(f, -line, .012)
        if v.get('tail'):
            f = smin(f, cone(q, np.array([0, .03, .105]), np.array([0, -.115, .125]), .026, .016), .02)
        if v.get('longhair'):
            back = smax(egg(q - [0, -.050, .042], (.092, .145, .066)), -(egg(q - [0, -.03, -.045], (.080, .12, .085))), .015)
            f = smin(f, back, .03)
        return f + .0016 * np.sin(np.arctan2(q[..., 0], q[..., 2]) * 44 + q[..., 1] * 60)

    def shoes(p, sole=False):
        f = np.full(p.shape[:-1], 9.)
        for i, s in enumerate(S):
            a, d = J['an', i], J['ft', i]
            up = unit(np.array([0, 1, 0]) - d * d[1]); side = np.cross(up, d)
            q = np.stack([(p - a) @ side, (p - a) @ up, (p - a) @ -d], -1)
            w = .043 * (.92 if fem else 1)
            if sole:
                k = box(q, (0, -.070, -.052), (w + .004, .010, .132), .009)
                k = smax(k, np.abs(q[..., 0]) - (w + .004) * np.clip(1.05 - ((q[..., 2] + .06) / .16) ** 4 * .5, .3, 1), .01)
            else:
                k = smin(box(q, (0, -.042, -.050), (w, .024, .126), .022), np.linalg.norm(q - [0, -.022, .012], axis=-1) - .046, .04)
                k = smax(k, np.abs(q[..., 0]) - w * np.clip(1.05 - ((q[..., 2] + .06) / .15) ** 4 * .5, .3, 1), .012)
                k = smax(k, -.062 - q[..., 1], .004)
            f = np.minimum(f, k)
        return f

    P = dict(skin=skin, shirt=shirt, trousers=trousers, shoes=shoes, sole=lambda p: shoes(p, True), eyes=eyes)
    if v.get('helmet'):
        def shell(p):
            q = hd(p) - [0, .030, .008]
            f = egg(q, (.118, .128, .134))
            f = np.abs(f + .012) - .012
            # Open face, as most riders in the city wear.
            f = smax(f, -box(q, (0, -.070, -.115), (.088, .085, .095), .05), .012)
            return smax(f, -.105 - q[..., 1] + q[..., 2] * .10, .012)
        P['extra'] = shell
        if v['helmet'] == 'visor':
            P['visor'] = lambda p: smax(np.abs(egg(hd(p) - [0, .025, .000], (.126, .134, .146))) - .005, np.maximum(hd(p)[..., 2] + .045, np.abs(hd(p)[..., 1] - .008) - .058), .004)
        else:
            P['visor'] = lambda p: box(hd(p) @ turn('x', -14).T, (0, .078, -.135), (.082, .006, .045), .005)
    else:
        P['hair'] = hair
    if v.get('cap'):
        def cap(p):
            q = hd(p)
            f = smax(egg(q - [0, .040, .012], (.092, .105, .112)), .052 - q[..., 1], .01)
            return smin(f, smax(box(q @ turn('x', -10).T, (0, .055, -.125), (.070, .004, .058), .004), np.hypot(q[..., 0], (q[..., 2] + .09) * .9) - .085, .01), .012)
        P['extra'] = cap
    if v.get('pack'):
        def pack(p):
            c = ch(p)
            f = box(c, (0, .20, .175), (.135, .185, .062), .05)
            f = smin(f, box(c, (0, .13, .235), (.10, .09, .03), .025), .02)
            for s in S:
                f = np.minimum(f, smax(np.abs(torso(p) - .020) - .006, np.maximum(np.abs(c[..., 0] - s * .098) - .020, np.maximum(.10 - c[..., 1], c[..., 2] - .13)), .006))
            return f
        P['extra'] = pack
    if v.get('bag'):
        def bag(p):
            c = ch(p)
            f = box(c - [.205, -.02, .045], 0, (.045, .11, .13), .03)
            strap = smax(np.abs(torso(p) - .022) - .004, np.abs(c[..., 0] * .84 + (c[..., 1] - .17) * -.54) - .013, .005)
            return np.minimum(f, smax(strap, -.02 - c[..., 1], .004))
        P['extra'] = bag
    if v.get('apron'):
        P['extra'] = lambda p: smax(np.abs(np.minimum(torso(p), hips(p)) - .024) - .004, np.maximum(ch(p)[..., 2] + .02, np.maximum(np.abs(ch(p)[..., 0]) - .125, ch(p)[..., 1] - .25)), .006)
    return P


def mesh(J, v, cell):
    """Every surface as a mesh of its own, so that sleeves and collars have clean edges."""
    P = body(J, v)
    pts = np.array([x for k, x in J.items() if isinstance(x, np.ndarray) and x.shape == (3,) and not (isinstance(k, tuple) and k[0] in ('hd', 'ft'))])
    lo, hi = pts.min(0) - [.17, .13, .24], pts.max(0) + [.17, .22, .27]
    everything = lambda p: np.min([f(p) for k, f in P.items() if k not in ('visor',)], axis=0)
    out = []
    for name, f in P.items():
        c = {'eyes': .003, 'visor': .006, 'sole': .009, 'skin': .0058, 'hair': .007}.get(name, cell)
        l, h = lo, hi
        if name in ('eyes', 'visor', 'hair'):
            l, h = J['skull'] - .22, J['skull'] + .22
        n = np.ceil((h - l) / c).astype(int) + 1
        ax = [l[i] + np.arange(n[i]) * c for i in range(3)]
        vol = np.empty(n, np.float32)
        for i in range(0, n[0], 16):
            vol[i:i + 16] = f(np.stack(np.meshgrid(ax[0][i:i + 16], ax[1], ax[2], indexing='ij'), -1))
        if vol.min() > 0:
            continue
        q, t, _, _ = marching_cubes(vol, 0, spacing=(c,) * 3)
        q = q + l
        for _ in range(3):
            q = q - np.clip(f(q), -c, c)[:, None] * gradient(f, q, .002)
        nrm = gradient(f, q, .004)
        t = t[:, ::-1]
        x = np.cross(q[t[:, 1]] - q[t[:, 0]], q[t[:, 2]] - q[t[:, 0]])
        if (np.einsum('ij,ij->i', x, nrm[t[:, 0]]) < 0).mean() > .5:
            t = t[:, ::-1]
        ao = np.zeros(len(q))
        for d, w in ((.02, .35), (.06, .35), (.15, .3)):
            ao += w * np.clip(everything(q + nrm * d) / d, 0, 1)
        # What lies inside other solids is never seen.
        hidden = np.min([g(q) for k, g in P.items() if k not in (name, 'visor')], axis=0) < -.012
        if name not in ('hair', 'visor', 'eyes'):
            t = t[~hidden[t].all(1)]
        m = Mesh(q, nrm, t, np.full(len(q), LOOK.index(name)), np.clip(.25 + .75 * ao, 0, 1))
        out.append(m.only(np.ones(len(t), bool)))
    return join(*out)


def segments(J):
    a = dict(pelvis=(J['pelvis'] - J['Rp'] @ [0, .03, 0], J['waist'] - J['Rp'] @ [0, .03, 0], .10), chest=(J['waist'] + J['Rc'] @ [0, .06, 0], J['neck'] - J['Rc'] @ [0, .05, 0], .10), head=(J['neck'] + J['Rh'] @ [0, .03, 0], J['skull'], .07))
    for i, s in enumerate('LR'):
        a['arm' + s] = (J['sh', i], J['el', i], .045); a['fore' + s] = (J['el', i], J['wr', i], .035)
        a['hand' + s] = (J['wr', i], J['wr', i] + J['hd', i] * .12, .025)
        a['thigh' + s] = (J['hip', i], J['kn', i], .07); a['shin' + s] = (J['kn', i], J['an', i], .05)
        a['foot' + s] = (J['an', i] - [0, .05, 0], J['an', i] + J['ft', i] * .12 - [0, .05, 0], .04)
    return a


def weights(v, part, J):
    """The two bones that move each point, packed into the texture coordinates."""
    seg = segments(J)
    D = np.stack([np.maximum(capsule(v, *seg[b]), .004) for b in BONES], 1)
    left = v[:, 0] < 0
    for k, b in enumerate(BONES):
        if b[-1] in 'LR':
            D[(left if b[-1] == 'R' else ~left) & (np.abs(v[:, 0]) > .004), k] = 9
        if b.startswith(('arm', 'fore', 'hand')):
            D[(part == LOOK.index('trousers')) | (part == LOOK.index('shoes')) | (part == LOOK.index('sole')), k] = 9
        if b.startswith(('thigh', 'shin', 'foot')):
            D[part == LOOK.index('shirt'), k] += .05
        if b != 'head':
            D[np.isin(part, [LOOK.index(n) for n in ('hair', 'eyes', 'visor')]), k] = 9
    extra = part == LOOK.index('extra')
    if extra.any():
        # A cap sits on the head; bags hang from the chest.
        on = 'head' if v[extra, 1].min() > 1.45 else 'chest'
        D[extra] = 9; D[extra, BONES.index(on)] = .01
    w = 1 / D ** 3.2
    order = np.argsort(-w, 1)[:, :2]
    a, b = np.take_along_axis(w, order, 1).T
    share = a / (a + b)
    share[share > .985] = 1
    return np.stack([order[:, 0] + 32. * order[:, 1], share], 1)


def matrices(J, R):
    """Movement of every bone from the resting figure R to J, as 3x4."""
    out = []

    def put(M, a, b):
        out.append(np.hstack([M, (b - M @ a)[:, None]]))
    put(J['Rp'], R['pelvis'], J['pelvis']); put(J['Rc'], R['waist'], J['waist']); put(J['Rh'], R['neck'], J['neck'])
    lines = [('sh', 'el'), ('el', 'wr')]
    body_turn = J['Rc']
    limb = {}
    for a, b in lines:
        for i in range(2):
            M = align(body_turn @ (R[b, i] - R[a, i]), J[b, i] - J[a, i]) @ body_turn
            limb[a, i] = M
            put(M, R[a, i], J[a, i])
    for i in range(2):
        M = align(limb['el', i] @ R['hd', i], J['hd', i]) @ limb['el', i]
        put(M, R['wr', i], J['wr', i])
    for a, b in [('hip', 'kn'), ('kn', 'an')]:
        for i in range(2):
            M = align(J['Rp'] @ (R[b, i] - R[a, i]), J[b, i] - J[a, i]) @ J['Rp']
            put(M, R[a, i], J[a, i])
    for i in range(2):
        put(align(R['ft', i], J['ft', i]), R['an', i], J['an', i])
    return np.array(out, np.float32)


STRIDE = 1.36


def walking(t):
    """One double step, 0 to 1. The ankles follow a drawn path, so that feet neither slide nor float."""
    ankles, feet, arms = [], [], []
    bob = .012 * np.cos(4 * np.pi * (t - .02))
    sway = .016 * np.sin(2 * np.pi * t)
    for i, s in enumerate(S):
        u = (t + (0 if i else .5)) % 1
        stand = .62
        if u < stand:
            z = -STRIDE * stand / 2 + STRIDE * u
            y, pitch = .080, 0
            k = u / stand
            if k < .14:
                pitch = 17 * (1 - k / .14)
            if k > .62:
                pitch = -48 * ((k - .62) / .38) ** 1.6; y += .085 * ((k - .62) / .38) ** 1.5
        else:
            k = (u - stand) / (1 - stand)
            e = k * k * (3 - 2 * k)
            z = STRIDE * stand / 2 - STRIDE * stand * e
            y = .080 + .085 * (1 - k) ** 2 + .075 * np.sin(np.pi * k) * (1 - .3 * k)
            pitch = -48 * (1 - k) ** 1.4 + 17 * k ** 2
        ankles.append((s * .072, y, z + .012))
        feet.append(turn('x', pitch) @ np.array([s * .10, 0, -1]))
        a = 25 * np.cos(2 * np.pi * (u - .03))
        up = turn('x', -a * -1 + -4) @ np.array([s * .16, -1, .0])
        low = turn('x', -a * -1 + 14 + 9 * -np.cos(2 * np.pi * u)) @ np.array([s * .06, -1, 0])
        arms.append((up, low))
    yaw = 6 * np.cos(2 * np.pi * t)
    return skeleton(pelvis=(sway, .912 + bob, 0), Rp=turn('y', yaw) @ turn('z', 2.2 * np.sin(2 * np.pi * t)), Rc=turn('x', -3) @ turn('y', -yaw * .9), Rh=turn('x', 2) @ turn('y', -yaw * .1),
                    ankles=ankles, knee=[(s * .10, .1, -1) for s in S], feet=feet, arms=arms)


def idle(kind, t):
    w = np.sin(2 * np.pi * t)
    lean = .022 + .008 * w
    legs = dict(ankles=[(s * .105, .080, .02 - .03 * (s > 0)) for s in S], knee=[(s * .15, .1, -1) for s in S], feet=[(s * .25, 0, -1) for s in S])
    p = (lean, .915, .004)
    tilt = turn('z', -2.2)
    if kind == 'stand':
        return skeleton(pelvis=p, Rp=tilt, Rc=turn('z', 1.5) @ turn('y', 3 * w), Rh=turn('y', 16 * np.sin(2 * np.pi * t + 1)) @ turn('x', -2), arms=[((s * .20, -1, .05), (s * .06, -1, -.22 - .02 * w)) for s in S], **legs)
    if kind == 'phone':
        return skeleton(pelvis=p, Rp=tilt, Rc=turn('x', -5) @ turn('y', 2 * w), Rh=turn('x', -26 - 2 * w), arms=[((-.20, -1, .05), (-.05, -1, -.18)), ((.18, -1, -.16), (-.36, .62 + .02 * w, -1))], hands=[(0, -1, -.2), (-.2, .75, -.7)], **legs)
    if kind == 'wait':
        # Arms folded.
        return skeleton(pelvis=p, Rp=tilt, Rc=turn('x', 2) @ turn('y', 2 * w), Rh=turn('y', -20 * np.sin(2 * np.pi * t)), arms=[((s * .24, -1, -.22), (-s * 1.0, .16 - .1 * (s > 0), -.42)) for s in S], hands=[(-s, -.05, .15) for s in S], **legs)
    if kind == 'cook':
        a = 2 * np.pi * t
        return skeleton(pelvis=(.0, .915, .0), Rp=np.eye(3), Rc=turn('x', -9) @ turn('y', 4 * w), Rh=turn('x', -20), arms=[((-.22, -1, -.18), (.10, -.12, -1)), ((.25, -1, -.22 + .06 * np.sin(a)), (-.12 + .14 * np.cos(a), -.05 + .05 * np.sin(a), -1))], **legs)
    # On a stool, elbows on the table.
    return skeleton(pelvis=(0, .515, .05), Rp=turn('x', -4), Rc=turn('x', -14), Rh=turn('x', -14 - 5 * w), arms=[((s * .20, -1, -.55), (-s * .14, .02 + (.10 + .10 * w) * (s > 0), -1)) for s in S],
                    ankles=[(s * .13, .080, -.33) for s in S], knee=[(s * .25, 1, -.6) for s in S], feet=[(s * .2, 0, -1) for s in S])


def driving():
    """Right-hand drive or left does not matter: the seat is given by the car. Origin at the hip point."""
    Rp, Rc = turn('x', 24), turn('x', 17)
    c = np.array([0, .285, -.405])
    tilt = turn('x', -24)
    # Hands on a rim of 18 cm, at a quarter to three and a little above.
    grip = [c + tilt @ np.array([s * .172, .050, .012]) for s in S]
    return skeleton(pelvis=(0, .035, 0), Rp=Rp, Rc=Rc, Rh=turn('x', 1), wrists=[g + np.array([s * .018, -.040, .062]) for g, s in zip(grip, S)], elbow=[(s * .55, -1, .15) for s in S],
                    hands=[(-s * .22, .50, -.85) for s in S], ankles=[(-.13, -.215, -.70), (.10, -.215, -.76)], knee=[(s * .16, 1, -.2) for s in S], feet=[(0, .35, -1), (.05, .45, -1)])


def passenger():
    return skeleton(pelvis=(0, .035, 0), Rp=turn('x', 24), Rc=turn('x', 18), Rh=turn('y', 14) @ turn('x', 2), wrists=[(s * .09, .12, -.30) for s in S], elbow=[(s * .7, -1, .4) for s in S], hands=[(-s * .3, -.12, -1) for s in S],
                    ankles=[(s * .11, -.215, -.66) for s in S], knee=[(s * .12, 1, -.2) for s in S], feet=[(0, .2, -1) for s in S])


def riding():
    """On the project's small motorcycle; origin on the road between the wheels, as the machine has it."""
    return skeleton(pelvis=(0, .945, .20), Rp=turn('x', -6), Rc=turn('x', -9), Rh=turn('x', 5), wrists=[(s * .285, 1.045, -.195) for s in S], elbow=[(s * .75, -1, .35) for s in S], hands=[(-s * .10, -.55, -.85) for s in S],
                    ankles=[(s * .165, .385, .02) for s in S], knee=[(s * .22, .5, -1) for s in S], feet=[(s * .10, -.06, -1) for s in S])


PEOPLE = {
    'man': dict(hem=.07),
    'woman': dict(woman=True, longhair=True, bag=True, sleeve=.5, hem=.085, girth=.93, wide=.9),
    'elder': dict(girth=1.17, cap=True, hair=.002, shorts=True, hem=.10, sleeve=.7),
    'student': dict(pack=True, hair=.018, girth=.92, wide=.95),
    'clerk': dict(woman=True, tail=True, long=True, hem=.05, girth=.96, wide=1.08),
}
COOK = dict(girth=1.05, apron=True, hair=.012)
CLIPS = [('walk', 24, lambda t: walking(t)), ('stand', 12, lambda t: idle('stand', t)), ('phone', 8, lambda t: idle('phone', t)), ('wait', 12, lambda t: idle('wait', t)), ('cook', 12, lambda t: idle('cook', t)), ('sit', 8, lambda t: idle('sit', t))]


def rough(m, count):
    return export.rough(m, count)


WEIGHT = dict(skin=2.3, hair=1.1, eyes=1.5, shoes=.8, sole=.35, trousers=.8)


def reduce(m, count):
    """Fewer triangles for every surface, more of them where faces and hands are."""
    parts = [m.only(m.part[m.f[:, 0]] == k) for k in np.unique(m.part[m.f[:, 0]])]
    size = []
    for q in parts:
        a = np.linalg.norm(np.cross(q.v[q.f[:, 1]] - q.v[q.f[:, 0]], q.v[q.f[:, 2]] - q.v[q.f[:, 0]]), axis=1).sum()
        size.append(a ** .75 * WEIGHT.get(LOOK[q.part[0]], 1))
    out = []
    for q, w in zip(parts, np.array(size) / sum(size)):
        want = max(12, int(count * w))
        if len(q.f) > want:
            u, inv = np.unique(np.round(q.v, 5), axis=0, return_inverse=True)
            f = inv.reshape(-1)[q.f]
            f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
            s = pyfqmr.Simplify(); s.setMesh(u, f)
            s.simplify_mesh(target_count=want, aggressiveness=4, preserve_border=False, verbose=False)
            v, f, _ = s.getMesh()
            i = cKDTree(q.v).query(v)[1]
            q = Mesh(v, q.n[i], f, np.full(len(v), q.part[0]), q.ao[i])
        out.append(q)
    return join(*out)


def person(name, v):
    R = standing()
    fine = mesh(R, v, .0095)
    nodes = []
    for level, count in ((0, 3400), (1, 900)):
        m = reduce(fine, count)
        m.uv = weights(m.v, m.part, R)
        nodes.append((f'body-{level}', m, None))
    if name == 'man':
        m = rough(reduce(fine, 1400), 210)
        m.uv = weights(m.v, m.part, R)
        nodes.append(('body-2', m, None))
    return nodes, float(fine.v[:, 1].max())


def seated(J, v, counts):
    fine = mesh(J, v, .0095)
    out = []
    for i, c in enumerate(counts):
        m = reduce(fine, c) if c > 400 else rough(reduce(fine, 1400), c)
        m.uv = np.zeros((len(m.v), 2))
        out.append((f'body-{i}', m, None))
    return out


def moves():
    R = standing()
    table, clips, at = [], {}, 0
    for name, n, f in CLIPS:
        for k in range(n):
            table.append(matrices(f(k / n), R))
        clips[name] = [at, n]; at += n
    return np.array(table, np.float32), clips


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    table, clips = moves()
    (OUT / 'moves.bin').write_bytes(table.astype('<f4').tobytes())
    facts = dict(bones=len(BONES), frames=len(table), clips=clips, stride=STRIDE)
    only = sys.argv[1:]
    for name, v in {**PEOPLE, 'cook': COOK}.items():
        if only and name not in only:
            continue
        nodes, top = person(name, v)
        export.glb(OUT / f'{name}.glb', nodes, {**facts, 'height': top})
    for name, J, v, counts in (('driver', driving(), dict(fist=True, hem=.05), (3000, 700)), ('passenger', passenger(), dict(woman=True, longhair=True, girth=.95, hem=.05), (2200, 500)),
                               ('rider', riding(), dict(fist=True, helmet='peak', long=True, hem=.06), (3600, 900, 190)), ('rider-visor', riding(), dict(fist=True, helmet='visor', hem=.06, sleeve=.66), (3600, 900, 190))):
        if only and name not in only:
            continue
        export.glb(OUT / f'{name}.glb', seated(J, v, counts), {'clips': {}})

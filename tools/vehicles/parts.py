"""Driving position of the pickup (right-hand drive), and the large and small vehicles."""
import numpy as np
from kit import *
from bodies import base, build, solid_of, wheel, smoothed, PICKUP

FLIP = lambda m: Mesh(m.v, -m.n, m.f[:, ::-1], m.part, m.ao, m.uv)


def seat_of(s):
    """Hip point of the driver: under the roof by the height of a sitting adult, and behind the front window."""
    zs = [q[0] for q in s.glass[0]]
    return [.42 if s.name == 'van' else .37 if s.width > 1.75 else .35, s.height - .95, max(zs) - .27]


def cabin(s, r):
    """What one sees through the windows of a car in traffic: lining, seats, dashboard and wheel."""
    shell = r['shell']
    x0, h, z0 = seat_of(s)
    zs, ys = [q[0] for q in s.cabin], [q[1] for q in s.cabin]
    back = min(max(zs) - .12, z0 + 1.75)
    low = h - .30
    half_width = s.width / 2 - .13
    room = lambda p: smax(smax(shell(p) + .05, np.abs(p[..., 0]) - half_width, .05), np.maximum(np.maximum(low - p[..., 1], p[..., 2] - back), min(zs) + .02 - p[..., 2]), .04)
    m = FLIP(solid(room, (-1, low - .06, min(zs) - .1), (1, s.height, back + .1), .05, 'cabin', half=True, ao=False))
    for poly in s.glass:
        g = smoothed(poly, .022)
        m = cut(m, lambda v: g(v[:, 2], v[:, 1]) - .012, 'glass', lambda p, n: np.abs(p[:, 0]) > .4)
    for (bot, top, y0, y1), sgn in ((s.screen, 1), (s.backlight, -1)):
        g = smoothed([(-bot - .03, y0 - .02), (bot + .03, y0 - .02), (top + .03, y1 - .02), (-top - .03, y1 - .02)], .05)
        m = cut(m, lambda v: g(v[:, 0], v[:, 1]), 'glass', lambda p, n: (n[:, 2] * sgn > .02) & (p[:, 1] > y0 - .1) & (p[:, 2] * sgn < .3))
    m = m.without('glass')
    m = cut(m, lambda v: s.glass[0][0][1] - v[:, 1] + .02, 'roofliner')
    m.ao = np.clip(.25 + .5 * (m.v[:, 1] - low) / .9, .2, .8)
    P = [m]

    def chair(x, z, wide):
        def f(p):
            q = p - np.array([x, h, z])
            c = box(rot(q, 'x', -6), (0, -.135, -.16), (wide, .055, .25), .045)
            b = rot(q, 'x', -20, (0, -.05, .10))
            f = smin(c, box(b, (0, .24, .155), (wide, .30, .05), .045), .05)
            for k in ((0,) if wide < .3 else (-.36, .36)):
                f = np.minimum(f, box(b, (k, .635, .155), (.125, .075, .045), .035))
            return f
        return solid(f, (x - wide - .05, h - .25, z - .5), (x + wide + .05, h + .8, z + .55), .032, 'fabric', ao=False)
    seats = [chair(x0, z0, .225), chair(-x0, z0, .225)]
    if back - z0 > 1.05:
        seats.append(chair(0, z0 + .86, half_width - .09))
    if s.name == 'van':
        seats.append(chair(0, z0 + 1.65, half_width - .09))
    for q in seats:
        q.ao = np.clip(.2 + .6 * (q.v[:, 1] - h + .2) / .8, .2, .8)
    P += seats
    # Dashboard below the windscreen, and the wheel where the driver's hands are.
    y1 = s.screen[2] - .02
    dash = lambda p: np.maximum(smax(box(p, (0, y1 - .16, z0 - .78), (half_width - .02, .15, .20), .06), -(p[..., 2] - z0 + .60) * -1 - .0, .02), shell(p) + .04)
    d = solid(dash, (-1, y1 - .4, z0 - 1.1), (1, y1 + .1, z0 - .45), .035, 'cabin', ao=False)
    d.ao[:] = .55
    P.append(d)
    c = np.array([x0, h + .285, z0 - .405])

    def rim(p):
        q = rot(p - c, 'x', 24)
        ring = np.hypot(np.hypot(q[..., 0], q[..., 1]) - .178, q[..., 2]) - .0145
        spokes = np.maximum(np.minimum(np.abs(q[..., 1]), np.maximum(np.abs(q[..., 0]), q[..., 1])) - .016, np.maximum(np.hypot(q[..., 0], q[..., 1]) - .175, np.abs(q[..., 2] + .012) - .008))
        hub = box(q, (0, 0, -.012), (.055, .05, .022), .02)
        return np.minimum(np.minimum(ring, spokes), hub)
    w = solid(rim, c - .24, c + .24, .0125, 'trim', ao=False)
    w.ao[:] = .7
    P.append(w)
    return join(*P)


def interior(s, r):
    """Cabin of the pickup: lining, dashboard, seats, doors, console. The driver sits at x = +0.38."""
    shell = r['shell']
    D = .38
    room = lambda p: smax(smax(shell(p) + .055, np.abs(p[..., 0]) - .80, .05),
                          np.maximum(np.maximum(.50 - p[..., 1], p[..., 2] - 1.03), -1.23 - p[..., 2]), .05)
    m = FLIP(solid(room, (-.85, .45, -1.3), (.85, 1.85, 1.1), .03, 'cabin', half=True))
    for poly in s.glass:
        g = smoothed(poly, .022)
        m = cut(m, lambda v: g(v[:, 2], v[:, 1]) - .012, 'glass', lambda p, n: np.abs(p[:, 0]) > .42)
    for (bot, top, y0, y1), sgn in ((s.screen, 1), (s.backlight, -1)):
        # The lining is narrower than the shell, so the pillars take their width from the opening.
        g = smoothed([(-bot - .02, y0 + .032), (bot + .02, y0 + .032), (top + .02, y1 - .065), (-top - .02, y1 - .065)], .05)
        m = cut(m, lambda v: g(v[:, 0], v[:, 1]), 'glass', lambda p, n: (n[:, 2] * sgn > .02) & (p[:, 1] > 1.1) & (p[:, 2] * sgn < .15))
    m = m.without('glass')
    m = cut(m, lambda v: 1.255 - v[:, 1], 'roofliner')
    m = cut(m, lambda v: v[:, 1] - .565, 'fabric')
    m.ao = np.clip(.35 + .65 * (m.v[:, 1] - .5) / 1.0, .3, 1)
    P = [m]

    face = rounded([(-1.24, 1.205), (-.93, 1.195), (-.845, 1.165), (-.815, 1.10), (-.835, .99), (-.875, .90), (-.90, .79), (-1.0, .70), (-1.24, .70)], .02)

    def dash(p):
        x, y, z = p[..., 0], p[..., 1], p[..., 2]
        f = smax(face(z + .05 * (x / .78) ** 2, y), np.abs(x) - .785, .03)
        hood = box(p - [D, 1.212, -.90], 0, (.185, .030, .10), .028)
        f = smin(f, hood, .05)
        nook = box(p - [D, 1.128, -.82], 0, (.165, .068, .060), .02)
        f = smax(f, -nook, .012)
        glove = np.abs(box(p - [-.40, .90, -.86], 0, (.20, .085, .2), .02)) - .0035
        f = smax(f, -glove, .006)
        band = np.maximum(np.abs(y - 1.045) - .004, np.abs(x + .30) - .26)
        f = smax(f, -np.maximum(band, -f - .006), .004)
        # Never through the bonnet or the doors.
        return np.maximum(f, shell(p) + .02)
    d = solid(dash, (-.82, .66, -1.28), (.82, 1.28, -.74), .0135, 'cabin')
    P.append(d)
    lip = np.array([find(dash, (x, 1.7, -.905), (0, -1, 0)) for x in np.linspace(-.70, .12, 40)])
    P.append(seam(lip, gradient(dash, lip)))
    # Trim strip, vents, controls.
    P.append(slab((-.40, 1.068, -.838), (.24, .011, .006), 'metal', 1, .004))
    for x, w in ((-.70, .055), (.68, .05), (-.085, .05), (.085, .05)):
        y, z = (1.10, -.835) if abs(x) > .2 else (1.055, -.822)
        if abs(x) < .2:
            y = .985
        P.append(slab((x, y, z), (w, .030, .012), 'gap', .4))
        for k in (-1, 0, 1):
            P.append(slab((x, y + k * .016, z + .010), (w * .94, .0028, .008), 'trim'))
        P.append(slab((x, y, z + .013), (w * 1.12, .0365, .004), 'trim', .8).without() if False else rod((x, y - .012, z + .02), (x, y + .012, z + .02), .004, 'chrome', 6))
    P.append(slab((0, 1.115, -.812), (.128, .078, .010), 'trim', 1, .006))
    for k, x in enumerate((-.085, 0, .085)):
        P += [rod((x, .915, -.865), (x, .915, -.832), .026, 'trim', 22), rod((x, .915, -.834), (x, .915, -.829), .021, 'metal', 22),
              slab((x, .925, -.828), (.0015, .008, .001), 'plate')]
    for x in np.linspace(-.10, .10, 6):
        P.append(slab((x, .865, -.872), (.013, .009, .006), 'trim', 1, .003))
    # Stalks and column.
    P.append(rod((D, 1.03, -.86), (D, 1.075, -.74), .042, 'cabin', 16, .7))
    P.append(rod((D + .03, 1.085, -.765), (D + .165, 1.105, -.755), .0075, 'trim', 10))
    P.append(rod((D - .03, 1.085, -.765), (D - .165, 1.105, -.755), .0075, 'trim', 10))
    # Pedals.
    for x, w in ((D - .10, .045), (D + .05, .028)):
        P.append(slab((x, .64, -1.02), (w, .035, .008), 'metal', .5))

    # Console with gear lever and handbrake.
    cons = lambda p: smin(box(p, (0, .66, -.50), (.115, .115, .44), .03), box(p, (0, .80, -.06), (.105, .085, .17), .035), .04)
    P.append(solid(cons, (-.16, .5, -.98), (.16, .92, .16), .014, 'cabin'))
    P.append(slab((0, .778, -.60), (.055, .004, .085), 'metal', .9, .003))
    P.append(rod((0, .77, -.60), (0, .885, -.585), .009, 'chrome', 10))
    P.append(solid(lambda p: capsule(p, (0, .895, -.588), (0, .935, -.575), .024), (-.05, .85, -.65), (.05, .98, -.52), .008, 'trim'))
    for z in (-.40, -.31):
        P.append(rod((.03, .779, z), (.03, .781, z), .036, 'gap', 20, .5))
    P.append(rod((-.055, .79, -.42), (-.055, .845, -.24), .013, 'trim', 10))

    def seat(x, z):
        def f(p):
            q = p - np.array([x, 0, z])
            c = box(rot(q, 'x', -6, (0, .80, 0)), (0, .795, -.20), (.245, .070, .26), .05)
            side = box(rot(q, 'x', -6, (0, .80, 0)), (0, .815, -.18), (.262, .072, .24), .05)
            groove = np.abs(q[..., 0]) - .165
            c = smin(c, smax(side, -groove, .05), .03)
            b = rot(q, 'x', -16, (0, .86, .07))
            back = box(b, (0, 1.14, .075), (.222, .30, .050), .045)
            wing = smax(box(b, (0, 1.10, .055), (.245, .25, .072), .045), -(np.abs(b[..., 0]) - .165), .05)
            back = smin(back, wing, .03)
            head = box(b, (0, 1.535, .075), (.135, .088, .045), .04)
            seam = np.minimum(np.abs(np.abs(q[..., 0]) - .10), 9)
            f = smin(c, back, .05)
            f = f + .004 * np.exp(-(seam / .005) ** 2)
            return np.minimum(f, head)
        m = solid(f, (x - .30, .66, z - .52), (x + .30, 1.66, z + .42), .017, 'fabric')
        posts = [rod((x + k, 1.36, z + .20), (x + k, 1.45, z + .235), .006, 'chrome', 6) for k in (-.05, .05)]
        belt = slab((x + (-.19 if x > 0 else .19), .80, z + .02), (.012, .055, .018), 'trim')
        seams = []
        for k in (-.165, -.10, .10, .165):
            low = [find(f, (x + k, 1.15, z + w), (0, -1, 0)) for w in np.linspace(-.38, -.02, 12)]
            up = [find(f, (x + k, y, z - .5), (0, 0, 1)) for y in np.linspace(.98, 1.36, 12)]
            for pts in (low, up):
                pts = np.array(pts)
                seams.append(seam(pts, gradient(f, pts)))
        return join(m, *posts, belt, *seams, slab((x, .64, z - .18), (.20, .08, .20), 'gap', .3))
    P += [seat(D, .12), seat(-D, .12)]
    bench = lambda p: smin(box(p, (0, .77, .62), (.66, .075, .235), .05), box(rot(p, 'x', -12, (0, .85, .82)), (0, 1.10, .84), (.66, .29, .055), .045), .05) + .004 * np.exp(-((np.abs(np.abs(p[..., 0]) - .22)) / .006) ** 2)
    P.append(solid(bench, (-.72, .66, .34), (.72, 1.48, 1.06), .022, 'fabric'))
    for x in (-.36, .36):
        P.append(solid(lambda p: box(p, (x, 1.46, .955), (.13, .07, .042), .035), (x - .17, 1.36, .88), (x + .17, 1.56, 1.03), .018, 'fabric'))

    # Door cards.
    for side in (1, -1):
        for z, l in ((-.42, .36), (.50, .27)):
            w = -float(find(lambda p: -room(p), (0, 1.0, z), (side, 0, 0))[0]) * -1
            P.append(solid(lambda p: smin(box(p, (w - side * .045, .985, z), (.050, .022, l), .02), box(p, (w - side * .010, .90, z + .02), (.022, .09, l * .95), .02), .04), (w - .12, .76, z - l - .05), (w + .12, 1.05, z + l + .05), .017, 'cabin'))
            P.append(slab((w - side * .035, 1.012, z - l * .45), (.024, .005, .045), 'trim', 1, .003))
            P.append(rod((w - side * .018, 1.085, z - l * .35), (w - side * .022, 1.085, z - l * .02), .009, 'chrome', 8))
            P.append(rod((w - side * .004, .67, z - l * .5), (w - side * .012, .67, z - l * .5), .075, 'trim', 24, .7))
    # The windscreen pillars, as one clean moulding from the dashboard to the roof.
    bot, top, y0, y1 = s.screen
    line = []
    for t in np.linspace(-.10, 1.12, 9):
        x, y = bot + (top - bot) * t + .010, y0 + (y1 - y0) * t
        q = find(shell, (x, y, -2.4), (0, 0, 1)) if t < 1 else line[-1] + (line[-1] - line[-2])
        line.append(q + (np.array([-.050, -.012, .062]) if t < 1 else 0))
    line = np.array(line)
    t = np.linspace(0, 1, len(line))
    # One even curve, whatever the bumps of the shell behind it.
    line = np.stack([np.polyval(np.polyfit(t, line[:, k], 2), np.linspace(0, 1, 25)) for k in range(3)], 1)

    def pillar(p):
        q = p.copy(); q[..., 0] = np.abs(q[..., 0])
        d = np.full(p.shape[:-1], 9.0)
        for a, b in zip(line, line[1:]):
            d = np.minimum(d, capsule(q, a, b, .027))
        return d
    P.append(solid(pillar, (-.86, 1.05, -1.30), (.86, 1.80, -.10), .014, 'roofliner', half=True))
    # Roof: visors, handles, lamp, mirror with its foot.
    for x in (D, -D):
        c = find(lambda p: -room(p), (x, 1.5, -.30), (0, 1, 0))
        P.append(slab(c + [0, -.012, 0], (.17, .009, .075), 'roofliner', .9, .008))
    P.append(slab((0, float(find(lambda p: -room(p), (0, 1.5, -.35), (0, 1, 0))[1]) - .012, -.35), (.075, .012, .06), 'roofliner', .9, .008))
    # Inner mirror, turned towards the driver.
    centre = np.array([0, 1.585, -.53])
    n = np.array([.36, -.055, 1.0]); n /= np.linalg.norm(n)
    u = np.cross([0, 1, 0], n); u /= np.linalg.norm(u)
    w = np.cross(n, u)
    o = rounded([(-.125, -.034), (.125, -.034), (.125, .034), (-.125, .034)], .028)

    def housing(p):
        q = p - centre
        return smax(o(q @ u, q @ w) - .005, np.abs(q @ n + .014) - .016, .010)
    P.append(solid(housing, centre - .17, centre + .17, .008, 'trim'))
    P.append(rod(centre - n * .02, (0, 1.675, -.575), .010, 'trim', 10))
    t = np.linspace(0, 2 * np.pi, 32, endpoint=False)
    k = lambda c, e: np.sign(c) * np.abs(c) ** e
    ring = [centre + n * .0035 + u * k(np.cos(a), .35) * .124 + w * k(np.sin(a), .45) * .033 for a in t]
    v = np.vstack([[centre + n * .0035], ring])
    uv = np.stack([((v - centre) @ u) / .248 + .5, ((v - centre) @ w) / .066 + .5], 1)
    inner = Mesh(v, np.tile(n, (33, 1)), [[0, i + 1, (i + 1) % 32 + 1] for i in range(32)], np.full(33, PART['mirror']), np.ones(33), uv)

    a = np.radians(12)
    cy, cz = 1.127, -.868
    h = .058
    display = quad([(D - .150, cy - h * np.cos(a), cz + h * np.sin(a)), (D + .150, cy - h * np.cos(a), cz + h * np.sin(a)), (D + .150, cy + h * np.cos(a), cz - h * np.sin(a)), (D - .150, cy + h * np.cos(a), cz - h * np.sin(a))], 'display')
    centre_display = quad([(-.115, 1.05, -.8005), (.115, 1.05, -.8005), (.115, 1.18, -.8005), (-.115, 1.18, -.8005)], 'display')

    # Steering wheel in its own frame: the column is the z axis towards the driver.
    def rim(p):
        rad = np.hypot(p[..., 0], p[..., 1])
        grip = .0155 + .0022 * np.exp(-((np.abs(np.arctan2(p[..., 1], np.abs(p[..., 0]))) - .45) / .25) ** 2)
        f = np.hypot(rad - .182, p[..., 2]) - grip
        hub = smax(rad - .070, np.abs(p[..., 2] + .022) - .022, .02)
        for x, y in ((.17, .01), (-.17, .01), (0, -.17)):
            e = np.array([x, y, 0]) / np.hypot(x, y)
            along = p @ e
            across = p @ np.array([-e[1], e[0], 0])
            arm = np.maximum(smax(np.abs(across) - .021, np.abs(p[..., 2] + .012) - .008, .01), np.maximum(-along, along - .178))
            f = smin(f, arm, .02)
        return smin(f, hub, .02)
    sw = solid(rim, (-.21, -.21, -.06), (.21, .21, .03), .0075, 'trim', ao=False)
    sw = cut(sw, lambda v: np.hypot(v[:, 0], v[:, 1]) - .062, 'cabin')
    for x in (-.11, .11):
        sw = join(sw, slab((x, .012, -.001), (.020, .010, .003), 'metal', 1, .002))
    ring = [(np.cos(a), np.sin(a), 0) for a in np.linspace(0, 2 * np.pi, 90)]
    # Along the inner side of the rim, where the leather is sewn together.
    sw = join(sw, seam([np.array(q) * .1675 + [0, 0, .0055] for q in ring], [np.array(q) * -.86 + [0, 0, .5] for q in ring]))
    return dict(interior=join(*P), inner=inner, display=display, centre=centre_display, steering=sw,
                column=dict(at=[D, 1.105, -.715], tilt=23), eye=[D, 1.50, -.10])


def big_box(s_len, w, y0, y1, r, taper=0.0, z=0):
    def f(p):
        q = p.copy()
        q[..., 2] = q[..., 2] - z
        t = np.clip((q[..., 1] - 1.2) / 2.0, 0, 1)
        q[..., 0] = q[..., 0] / (1 - .035 * t)
        front = -s_len / 2 + taper * np.clip((q[..., 1] - 1.0) / 2.0, 0, 1) ** 1.6 + .10 * (q[..., 0] / (w / 2)) ** 2
        g = box(q, (0, (y0 + y1) / 2, 0), (w / 2, (y1 - y0) / 2, s_len / 2), r)
        return smax(g, front - q[..., 2], .10)
    return f


def wells(f, axles, R, w, depth=.42):
    def g(p):
        d = f(p)
        for z in axles:
            d = smax(d, -np.maximum(np.hypot(p[..., 2] - z, p[..., 1] - R) - R - .09, w / 2 - depth - np.abs(p[..., 0])), .015)
        return d
    return g


def cut_rect(m, poly, name, plane, where, r=.04):
    g = smoothed(poly, r)
    a, b = plane
    return cut(m, lambda v: g(v[:, a], v[:, b]), name, where)


def bus(cell=.04, lod=0):
    """City bus, 11.6 m, doors on the left as in Thailand."""
    L, W, R = 11.6, 2.5, .48
    ax = (-3.35, 2.65)
    f = wells(big_box(L, W, .32, 3.12, .16, .28), ax, R, W)
    m = solid(f, (-1.4, .2, -L / 2 - .1), (1.4, 3.3, L / 2 + .1), cell, half=True)
    side = lambda p, n: np.abs(n[:, 0]) > .5
    left = lambda p, n: n[:, 0] < -.5
    front = lambda p, n: (n[:, 2] < -.4)
    back = lambda p, n: (n[:, 2] > .4)
    m = cut(m, lambda v: np.maximum(np.minimum(*[np.hypot(v[:, 2] - c, v[:, 1] - R) - R - .094 for c in ax]), np.abs(v[:, 0]) - W / 2 + .02), 'gap')
    m = cut_rect(m, [(-5.35, 1.32), (5.45, 1.32), (5.45, 2.52), (-5.35, 2.52)], 'trim', (2, 1), side)
    for i in range(7):
        z = -4.45 + i * 1.42
        m = cut_rect(m, [(z, 1.38), (z + 1.34, 1.38), (z + 1.34, 2.46), (z, 2.46)], 'glass', (2, 1), side)
    for z in (-5.25, .10):
        w = .74 if z < 0 else 1.25
        m = cut_rect(m, [(z, .42), (z + w, .42), (z + w, 2.50), (z, 2.50)], 'trim', (2, 1), left)
        for k in range(2):
            a = z + .05 + k * w / 2
            m = cut_rect(m, [(a, .56), (a + w / 2 - .09, .56), (a + w / 2 - .09, 2.42), (a, 2.42)], 'glass', (2, 1), left)
    m = cut_rect(m, [(-1.12, 1.12), (1.12, 1.12), (1.06, 2.95), (-1.06, 2.95)], 'trim', (0, 1), front, .08)
    m = cut_rect(m, [(-1.06, 1.18), (1.06, 1.18), (1.02, 2.50), (-1.02, 2.50)], 'glass', (0, 1), front, .08)
    m = cut_rect(m, [(-.80, 2.60), (.80, 2.60), (.80, 2.86), (-.80, 2.86)], 'gap', (0, 1), front, .02)
    m = cut_rect(m, [(-.95, 1.75), (.95, 1.75), (.92, 2.72), (-.92, 2.72)], 'glass', (0, 1), back, .08)
    m = cut_rect(m, [(-.9, .72), (.9, .72), (.9, 1.28), (-.9, 1.28)], 'trim', (0, 1), back, .03)
    m = cut(m, lambda v: v[:, 1] - .42, 'trim')
    for sx in (1, -1):
        m = cut_rect(m, [(sx * 1.10, .72), (sx * .72, .72), (sx * .72, .92), (sx * 1.10, .92)], 'head', (0, 1), front, .05)
        m = cut_rect(m, [(sx * 1.14, .95), (sx * 1.0, .95), (sx * 1.0, 1.62), (sx * 1.14, 1.62)], 'tail', (0, 1), back, .03)
    P = [m]
    for y in np.linspace(.78, 1.22, 8) if not lod else []:
        P.append(slab((0, y, L / 2 + .006), (.86, .012, .012), 'gap', .6))
    P.append(slab((0, .60, -L / 2 - .02), (.26, .055, .012), 'plate'))
    P.append(slab((0, .56, L / 2 + .01), (.26, .055, .012), 'plate'))
    P.append(slab((0, 3.20, .6), (.85, .13, 1.6), 'lower', 1, 0 if lod else .08))
    P.append(slab((0, 3.18, -2.9), (.7, .10, .5), 'lower', 1, 0 if lod else .08))
    for sx in (1, -1):
        P += [rod((sx * 1.18, 2.55, -L / 2 + .25), (sx * 1.36, 2.45, -L / 2 - .22), .018, 'trim', 8), slab((sx * 1.38, 2.20, -L / 2 - .24), (.095, .20, .05), 'trim', 1, 0 if lod else .035),
              rod((sx * .28, 1.16, -L / 2 - .03), (sx * .75, 1.72, -L / 2 + .02), .010, 'trim', 6)]
        for z in np.linspace(-4.8, 4.8, 7) if not lod else []:
            P.append(slab((sx * 1.252, 1.02, z), (.006, .015, .04), 'signal'))
    return dict(body=join(*P), length=L, width=W, height=3.33, R=R, axles=ax, tyre=.29, track=W / 2 - .17, double=[ax[1]])


def truck(cell=.032, lod=0):
    """Six-wheel lorry with a forward cab and a box body."""
    L, W, R = 7.6, 2.3, .43
    ax = (-2.65, 1.55)
    cab_l = 1.75
    c0 = -L / 2 + cab_l / 2
    f = wells(big_box(cab_l, 2.08, .48, 2.42, .14, .36, c0), (ax[0],), R, 2.08)
    m = solid(f, (-1.2, .35, -L / 2 - .1), (1.2, 2.6, -L / 2 + cab_l + .1), cell, half=True)
    side = lambda p, n: np.abs(n[:, 0]) > .5
    front = lambda p, n: n[:, 2] < -.35
    z0 = -L / 2
    m = cut(m, lambda v: np.maximum(np.hypot(v[:, 2] - ax[0], v[:, 1] - R) - R - .094, np.abs(v[:, 0]) - 1.02), 'gap')
    m = cut_rect(m, [(z0 + .22, 1.42), (z0 + .46, 2.14), (z0 + 1.42, 2.14), (z0 + 1.42, 1.42)], 'trim', (2, 1), side)
    m = cut_rect(m, [(z0 + .30, 1.47), (z0 + .50, 2.09), (z0 + 1.36, 2.09), (z0 + 1.36, 1.47)], 'glass', (2, 1), side)
    m = cut_rect(m, [(-.98, 1.34), (.98, 1.34), (.90, 2.18), (-.90, 2.18)], 'trim', (0, 1), front, .07)
    m = cut_rect(m, [(-.93, 1.39), (.93, 1.39), (.86, 2.13), (-.86, 2.13)], 'glass', (0, 1), front, .07)
    m = cut_rect(m, [(-.72, .98), (.72, .98), (.74, 1.20), (-.74, 1.20)], 'gap', (0, 1), front, .03)
    m = cut_rect(m, [(-1.1, .46), (1.1, .46), (1.1, .74), (-1.1, .74)], 'trim', (0, 1), front, .03)
    for sx in (1, -1):
        m = cut_rect(m, [(sx * 1.0, .78), (sx * .66, .78), (sx * .66, .94), (sx * 1.0, .94)], 'head', (0, 1), front, .04)
    band = line_band([(z0 + .20, .62), (z0 + .18, 1.36), (z0 + .44, 2.2), (z0 + 1.46, 2.2), (z0 + 1.46, 1.05)], .014)
    if not lod:
        m = sink(cut(m, lambda v: band(v[:, 2], v[:, 1]), 'metal', side), 'metal', .008, 'gap', .4)
    P = [m]
    for y in (1.03, 1.09, 1.15):
        P.append(slab((0, y, z0 + .015), (.70, .012, .02), 'chrome'))
    b0, b1 = z0 + cab_l + .10, L / 2
    zc, hl = (b0 + b1) / 2, (b1 - b0) / 2
    P.append(slab((0, 2.0, zc), (W / 2, 1.08, hl), 'tint', 1, 0))
    n = 22
    for i in range(0 if lod else n):
        z = b0 + .1 + i * (2 * hl - .2) / (n - 1)
        for sx in (1, -1):
            P.append(slab((sx * (W / 2 + .008), 2.0, z), (.010, .98, .035), 'tint', .92))
    for y in (.93, 3.07):
        for sx in (1, -1):
            P.append(slab((sx * (W / 2 + .012), y, zc), (.018, .045, hl + .01), 'metal'))
        for z in (b0 - .005, b1 + .005):
            P.append(slab((0, y, z), (W / 2 + .02, .045, .02), 'metal'))
    for x in (-.55, -.02, .02, .55):
        P.append(rod((x * 1.0, 1.0, b1 + .03), (x * 1.0, 3.0, b1 + .03), .016, 'metal', 4 if lod else 8))
    P.append(slab((0, .78, .55), (.42, .10, L / 2 - .75), 'gap', .5))
    for sx in (1, -1):
        P.append(slab((sx * .95, .62, -.55), (.10, .20, .55), 'metal', .6, 0 if lod else .04))
        P.append(slab((sx * 1.10, .62, 3.0), (.015, .10, .62), 'metal', .8))
        P.append(slab((sx * .92, .74, b1 + .03), (.15, .055, .025), 'tail'))
        P.append(rod((sx * 1.04, 2.05, z0 + .30), (sx * 1.20, 2.02, z0 + .12), .014, 'trim', 8))
        P.append(slab((sx * 1.22, 1.78, z0 + .12), (.09, .20, .04), 'trim', 1, 0 if lod else .03))
        P.append(rod((sx * .2, 1.38, z0 + .10), (sx * .68, 1.80, z0 + .20), .010, 'trim', 6))
        for z in np.linspace(-1.6, 3.4, 5) if not lod else []:
            P.append(slab((sx * (W / 2 + .03), .98, z), (.006, .015, .04), 'signal'))
        for z in (ax[1],):
            P.append(slab((sx * .93, 1.0, z), (.22, .012, .62), 'gap', .6))
            P.append(slab((sx * .93, .55, z + .72), (.22, .25, .008), 'gap', .6))
    P.append(slab((0, .52, b1 - .05), (1.0, .05, .05), 'metal', .8))
    P.append(slab((0, .60, z0 - .015), (.17, .055, .008), 'plate'))
    P.append(slab((-.45, .60, b1 + .02), (.17, .055, .008), 'plate'))
    P.append(rod((-1.0, R, ax[1]), (1.0, R, ax[1]), .07, 'gap', 10, .5))
    return dict(body=join(*P), length=L, width=W, height=3.12, R=R, axles=ax, tyre=.23, track=.98, double=[ax[1]])


def steel_wheel(R, width, detail=1.0, double=False):
    """Pressed-steel wheel of buses and lorries; `double` adds the inner tyre."""
    w = width / 2
    n = int(40 * detail)
    r = R * .56
    prof = [(r, -w * .9), (r + .02, -w), (R - .07, -w), (R - .012, -w * .82), (R, -w * .7), (R, w * .7), (R - .012, w * .82), (R - .07, w), (r + .02, w), (r, w * .9)]
    P = [lathe(prof, n, 'rubber', ao=.85)]
    d = w * .80 - (.0 if not double else .10)
    P.append(lathe([(0, d + .02), (.10, d + .02), (.115, d - .03), (r * .62, d - .05), (r * .86, d - .14), (r - .015, d - .10), (r - .01, w * .94), (r, w * .9)], n, 'rim', ao=.9))
    if detail > .6:
        for t in np.linspace(0, 2 * np.pi, 9)[:-1]:
            c = np.array([0, np.cos(t), np.sin(t)])
            P.append(rod(c * .15 + [d - .05, 0, 0], c * .15 + [d - .012, 0, 0], .013, 'metal', 6))
            e = np.array([0, np.cos(t + .39), np.sin(t + .39)])
            P.append(rod(e * r * .74 + [d - .105, 0, 0], e * r * .74 + [d - .088, 0, 0], .028, 'gap', 10, .4))
    m = join(*P)
    if double:
        m = join(m, lathe(prof, n, 'rubber', ao=.6).moved((-width - .06, 0, 0)))
    return m


def motorcycle(cell=.017, lod=0):
    """Small step-through motorcycle, the kind parked along every soi. Scenery only."""
    R = .285
    zf, zr = -.62, .60
    P = []
    for z in (zf, zr):
        t = lathe([(0, .03), (R * .8, .034), (R, .02), (R, -.02), (R * .8, -.034), (0, -.03)], 9 if lod == 2 else 14, 'rubber') if lod else wheel(R, .075, 5, .5)
        P.append(t.moved((-.0, R, z)))
        if not lod:
            P.append(t.mirrored().moved((0, R, z)))

    def shell(p):
        q = np.abs(p[..., 0])
        x = p.copy(); x[..., 0] = q
        leg = smax(box(rot(x, 'x', -22, (0, .62, -.36)), (0, .60, -.36), (.19, .25, .012), .012), -box(x, (0, .62, -.30), (.05, .5, .3), .02), .03)
        nose = capsule(p, (0, .50, -.47), (0, .90, -.34), .075)
        head = np.linalg.norm((p - np.array([0, .965, -.36])) / np.array([.15, .085, .10]), axis=-1) * .085 - .085
        tail = smax(capsule(p, (0, .60, .10), (0, .74, .72), .13) , q - .095, .05)
        mid = capsule(p, (0, .42, -.30), (0, .50, .25), .085)
        guard = smax(np.abs(np.hypot(p[..., 2] - zf, p[..., 1] - R) - R - .035) - .010, np.maximum(q - .055, R + .02 - p[..., 1] + (p[..., 2] - zf) * .5), .01)
        return np.minimum(smin(smin(smin(leg, nose, .05), head, .04), smin(tail, mid, .06), .03), guard)
    m = solid(shell, (-.3, .2, -1.05), (.3, 1.15, 1.0), cell, 'paint')
    m = cut(m, lambda v: np.linalg.norm((v - [0, .955, -.45]) / [.085, .06, .08], axis=1) - 1, 'head')
    m = cut(m, lambda v: np.maximum(np.abs(v[:, 0]) - .06, np.abs(v[:, 2] - .83) - .05), 'tail')
    m = cut(m, lambda v: v[:, 1] - .50, 'trim', lambda p, n: (p[:, 2] > -.35) & (p[:, 2] < .4))
    P.append(m)
    P.append(solid(lambda p: smax(box(rot(p, 'x', 4, (0, .8, .3)), (0, .80, .30), (.125, .045, .36), .04), np.abs(p[..., 0]) - .13 + .05 * np.clip(-p[..., 2] + .15, 0, 1), .03), (-.2, .7, -.12), (.2, .92, .72), cell, 'cabin'))
    if lod == 2:
        return join(*P)
    P += [rod((-.30, .985, -.27), (.30, .985, -.27), .012, 'trim', 8), rod((-.33, .985, -.26), (-.23, .985, -.27), .018, 'trim', 10), rod((.23, .985, -.27), (.33, .985, -.26), .018, 'trim', 10)]
    for sx in (1, -1):
        P += [rod((sx * .055, R, zf), (sx * .055, .62, -.47), .017, 'metal', 8), rod((sx * .06, R, zr), (sx * .075, .62, .42), .015, 'chrome', 8), rod((sx * .06, R, zr), (sx * .06, .36, .1), .016, 'trim', 6),
              rod((sx * .20, .98, -.28), (sx * .25, 1.13, -.26), .005, 'trim', 6), slab((sx * .265, 1.165, -.25), (.055, .034, .010), 'trim', 1, .008)]
    P += [rod((.10, .30, .05), (.13, .36, .78), .036, 'chrome', 12), slab((0, .38, .02), (.09, .09, .15), 'metal', .6, .03), rod((-.13, .30, .08), (.13, .30, .08), .012, 'trim', 6),
          rod((-.05, .30, .1), (-.24, .02, .02), .011, 'metal', 6), slab((0, .60, .885), (.10, .075, .004), 'plate')]
    # Wire basket.
    for y in (.72, .80, .88) if not lod else ():
        for a, b in (((-.13, y, -.66), (.13, y, -.66)), ((-.13, y, -.46), (.13, y, -.46)), ((-.13, y, -.66), (-.13, y, -.46)), ((.13, y, -.66), (.13, y, -.46))):
            P.append(rod(a, b, .004, 'metal', 4))
    return join(*P)

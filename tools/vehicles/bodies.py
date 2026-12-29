"""The vehicles themselves. Every curve below was drawn for this project; none follows a real model."""
import numpy as np
from kit import *

X, Y, Z = 0, 1, 2


class Spec:
    def __init__(self, **k):
        self.__dict__.update(k)


def base(**k):
    d = dict(kind='car', cell=0.02, pillars=[], crown=0.045, screen_crown=0.10, tumble=0.33, sill=0.30,
             flare=0.03, arch=0.065, tyre=0.215, doors=[], bed=None, spokes=7, grille='bars', roof_rails=False)
    d.update(k)
    return Spec(**d)


# Side views are (z, y) from the nose (-z) to the tail. 'c' marks a sharp corner.
PICKUP = base(
    name='pickup', length=5.32, width=1.87, height=1.80, R=0.385, front=-1.63, rear=1.46,
    body=[(-2.50, .47, 'c'), (-2.62, .60), (-2.655, .80), (-2.63, 1.00), (-2.52, 1.105), (-2.2, 1.15), (-1.7, 1.185), (-1.15, 1.215, 'c'),
          (0.3, 1.225), (1.12, 1.235, 'c'), (1.9, 1.24), (2.58, 1.25, 'c'), (2.635, 1.16), (2.64, .9), (2.60, .62), (2.50, .56, 'c'), (1.9, .50), (0.9, .42), (-0.9, .42), (-1.9, .44)],
    cabin=[(-1.30, 1.10, 'c'), (-1.12, 1.23), (-.80, 1.46), (-.48, 1.665), (-.22, 1.755), (0.1, 1.79), (0.55, 1.785), (0.86, 1.745), (0.99, 1.66), (1.06, 1.45), (1.13, 1.2), (1.14, 1.10, 'c')],
    plan=[(-2.66, .66), (-2.60, .765), (-2.48, .845), (-2.2, .90), (-1.7, .922), (-1, .928), (1.1, .928), (2.2, .922), (2.55, .905), (2.66, .85)],
    section=[(.40, -.055), (.52, -.018), (.68, -.004), (.80, -.012), (.95, .0), (1.08, .004), (1.18, -.012), (1.26, -.05), (1.4, -.09)],
    glass=[[(-.86, 1.275), (-.40, 1.605), (-.235, 1.675), (-.02, 1.69), (-.02, 1.275)], [(.055, 1.275), (.055, 1.69), (.55, 1.685), (.80, 1.63), (.885, 1.275)]],
    blackout=[[(-1.0, 1.245), (-.42, 1.655), (-.26, 1.71), (.60, 1.72), (.87, 1.665), (.975, 1.245)]],
    doors=[[(-1.02, .50), (-1.04, .8), (-1.03, 1.22), (-.97, 1.262), (-.46, 1.62), (-.27, 1.705), (.018, 1.725)], [(.018, .46), (.018, 1.73)], [(.02, 1.728), (.62, 1.722), (.86, 1.67), (.93, 1.40), (.955, 1.2), (.93, .98), (.84, .82), (.80, .62), (.80, .46)]],
    sill_line=.485, screen=(.70, .60, 1.255, 1.70), backlight=(.62, .56, 1.29, 1.62), hood_z=-1.22, hood_x=.70,
    head=[(.47, .955), (.50, 1.045), (.72, 1.075), (.93, 1.085), (.95, 1.0), (.80, .93), (.60, .925)], head_zmax=-2.10,
    drl=[(.50, .965), (.70, .955), (.86, .985)],
    grille_poly=[(-.46, .80), (-.50, .93), (-.455, 1.055), (.455, 1.055), (.50, .93), (.46, .80)], bars=[.845, .895, .945, .995],
    intake=[(-.55, .56), (-.60, .69), (.60, .69), (.55, .56)], fog=(.74, .64), bumper_y=.77,
    tail=[(.775, .80), (.775, 1.185), (.95, 1.19), (.95, .80)], tail_zmin=2.44, handles=[(-.12, 1.10), (.80, 1.10)], mirror=(-.78, 1.30),
    bed=(.755, 1.235, 2.545, .72), tailgate=[(-.735, .74), (-.735, 1.235), (.735, 1.235), (.735, .74)], tail_plate=.60, crown=.05, tumble=.34, flare=.045, cell=.0185)

SEDAN = base(
    name='sedan', length=4.62, width=1.79, height=1.45, R=0.325, front=-1.37, rear=1.33,
    body=[(-2.16, .33, 'c'), (-2.27, .45), (-2.305, .60), (-2.27, .73), (-2.12, .815), (-1.7, .89), (-1.2, .945), (-.92, .97, 'c'),
          (.5, .99), (1.5, 1.01), (2.0, 1.025), (2.24, 1.02, 'c'), (2.30, .93), (2.31, .72), (2.27, .48), (2.18, .36, 'c'), (1.4, .24), (-1.4, .24)],
    cabin=[(-1.12, .84, 'c'), (-.90, .985), (-.50, 1.20), (-.12, 1.375), (.22, 1.44), (.55, 1.45), (.95, 1.415), (1.35, 1.29), (1.72, 1.12), (2.02, 1.01), (2.05, .84, 'c')],
    plan=[(-2.31, .52), (-2.24, .66), (-2.08, .775), (-1.8, .845), (-1.3, .882), (0, .892), (1.4, .885), (2.0, .845), (2.2, .78), (2.31, .66)],
    section=[(.24, -.06), (.36, -.018), (.52, -.002), (.64, -.010), (.80, .0), (.90, -.004), (1.0, -.035), (1.15, -.07)],
    glass=[[(-.60, 1.02), (-.22, 1.245), (.02, 1.325), (.22, 1.352), (.22, 1.03)], [(.285, 1.03), (.285, 1.355), (.62, 1.352), (.96, 1.29), (1.27, 1.17), (1.33, 1.045)]],
    blackout=[[(-.78, .998), (-.24, 1.28), (.04, 1.365), (.40, 1.392), (.70, 1.382), (1.05, 1.31), (1.45, 1.13), (1.56, 1.03)]],
    doors=[[(-.86, .30), (-.90, .62), (-.86, .95), (-.80, .99), (-.26, 1.285), (.03, 1.375), (.255, 1.40)], [(.255, .28), (.255, 1.40)], [(.255, 1.40), (.70, 1.39), (1.04, 1.315), (1.24, 1.15), (1.26, .95), (1.16, .78), (.97, .64), (.92, .5), (.92, .28)]],
    sill_line=.305, screen=(.70, .53, 1.0, 1.37), backlight=(.66, .53, 1.08, 1.375), hood_z=-1.0, hood_x=.72,
    head=[(.47, .635), (.50, .705), (.68, .745), (.90, .795), (.90, .72), (.70, .635), (.56, .615)], head_zmax=-1.62,
    drl=[(.50, .645), (.66, .65), (.80, .70)], grille_poly=[(-.42, .565), (-.46, .70), (.46, .70), (.42, .565)], bars=[.60, .635, .67],
    intake=[(-.56, .34), (-.62, .455), (.62, .455), (.56, .34)], fog=(.68, .44), bumper_y=.54,
    tail=[(.42, .80), (.46, .905), (.92, .935), (.92, .82), (.70, .775)], tail_zmin=1.98, handles=[(.13, .885), (1.02, .90)], mirror=(-.56, 1.04),
    lid=[(-.70, 1.0), (-.70, .70), (.70, .70), (.70, 1.0)], tail_plate=.76, crown=.04)

HATCH = base(
    name='hatchback', length=4.02, width=1.72, height=1.50, R=0.31, front=-1.28, rear=1.27,
    body=[(-1.88, .33, 'c'), (-1.975, .46), (-2.00, .62), (-1.95, .77), (-1.80, .86), (-1.45, .94), (-1.05, 1.0), (-.85, 1.02, 'c'),
          (.5, 1.045), (1.5, 1.075), (1.9, 1.08, 'c'), (1.985, .95), (2.00, .70), (1.96, .46), (1.88, .36, 'c'), (1.2, .25), (-1.2, .25)],
    cabin=[(-1.06, .88, 'c'), (-.84, 1.035), (-.50, 1.235), (-.14, 1.415), (.20, 1.49), (.60, 1.50), (1.10, 1.475), (1.52, 1.425), (1.74, 1.30), (1.90, 1.10), (1.93, .88, 'c')],
    plan=[(-2.01, .48), (-1.95, .62), (-1.8, .74), (-1.5, .815), (-1.0, .85), (0, .858), (1.2, .852), (1.75, .815), (1.93, .75), (2.01, .64)],
    section=[(.25, -.055), (.36, -.016), (.52, .0), (.66, -.012), (.84, .002), (.95, -.004), (1.05, -.035), (1.2, -.07)],
    glass=[[(-.56, 1.07), (-.20, 1.29), (.02, 1.365), (.20, 1.39), (.20, 1.085)], [(.265, 1.085), (.265, 1.395), (.70, 1.395), (1.06, 1.36), (1.10, 1.12)]],
    blackout=[[(-.74, 1.045), (-.24, 1.325), (.02, 1.41), (.36, 1.435), (.9, 1.43), (1.36, 1.37), (1.52, 1.17), (1.42, 1.075)]],
    doors=[[(-.80, .32), (-.84, .64), (-.80, .99), (-.74, 1.035), (-.27, 1.33), (.0, 1.42), (.235, 1.445)], [(.235, .29), (.235, 1.445)], [(.235, 1.445), (.8, 1.445), (1.12, 1.41), (1.16, 1.2), (1.14, .98), (1.04, .80), (.87, .64), (.83, .5), (.83, .29)]],
    sill_line=.315, screen=(.67, .53, 1.05, 1.42), backlight=(.62, .56, 1.10, 1.40), hood_z=-.94, hood_x=.68,
    head=[(.44, .69), (.47, .77), (.66, .83), (.88, .90), (.88, .80), (.68, .70), (.54, .67)], head_zmax=-1.32,
    drl=[(.47, .70), (.63, .715), (.77, .78)], grille_poly=[(-.40, .63), (-.42, .70), (.42, .70), (.40, .63)], bars=[.665],
    intake=[(-.52, .34), (-.60, .52), (.60, .52), (.52, .34)], fog=(.66, .46), bumper_y=.58,
    tail=[(.60, .78), (.62, 1.06), (.90, 1.08), (.90, .86), (.72, .76)], tail_zmin=1.68, handles=[(.11, .945), (.98, .965)], mirror=(-.52, 1.09),
    lid=[(-.64, 1.30), (-.66, .60), (.66, .60), (.64, 1.30)], tail_plate=.70, crown=.045)

SUV = base(
    name='suv', length=4.76, width=1.86, height=1.76, R=0.375, front=-1.41, rear=1.40,
    body=[(-2.24, .45, 'c'), (-2.345, .58), (-2.375, .78), (-2.35, .99), (-2.22, 1.09), (-1.8, 1.14), (-1.3, 1.175), (-.98, 1.19, 'c'),
          (.4, 1.20), (1.6, 1.215), (2.24, 1.22, 'c'), (2.35, 1.08), (2.37, .82), (2.33, .58), (2.24, .47, 'c'), (1.5, .36), (-1.5, .36)],
    cabin=[(-1.18, 1.05, 'c'), (-.96, 1.205), (-.66, 1.42), (-.32, 1.625), (0.0, 1.71), (.5, 1.735), (1.2, 1.725), (1.85, 1.69), (2.08, 1.60), (2.22, 1.36), (2.30, 1.18), (2.30, 1.05, 'c')],
    plan=[(-2.38, .60), (-2.31, .73), (-2.15, .83), (-1.8, .892), (-1.2, .918), (0, .925), (1.5, .92), (2.1, .885), (2.28, .82), (2.38, .72)],
    section=[(.36, -.06), (.48, -.018), (.64, .0), (.78, -.012), (.95, .002), (1.08, .0), (1.2, -.035), (1.35, -.07)],
    glass=[[(-.68, 1.255), (-.34, 1.50), (-.12, 1.59), (.10, 1.615), (.10, 1.265)], [(.165, 1.265), (.165, 1.62), (.72, 1.62), (.99, 1.61), (.99, 1.28)], [(1.10, 1.285), (1.10, 1.605), (1.55, 1.585), (1.80, 1.50), (1.70, 1.31)]],
    blackout=[[(-.86, 1.22), (-.36, 1.55), (-.12, 1.635), (.4, 1.665), (1.2, 1.66), (1.72, 1.62), (2.0, 1.47), (1.9, 1.245)]],
    doors=[[(-.88, .46), (-.92, .78), (-.90, 1.17), (-.84, 1.22), (-.40, 1.55), (-.14, 1.645), (.132, 1.675)], [(.132, .43), (.132, 1.675)], [(.132, 1.675), (.8, 1.68), (1.04, 1.665), (1.07, 1.3), (1.05, 1.08), (.98, .90), (.90, .75), (.88, .43)]],
    sill_line=.45, screen=(.72, .58, 1.225, 1.64), backlight=(.64, .57, 1.26, 1.60), hood_z=-1.05, hood_x=.72,
    head=[(.50, .93), (.52, 1.02), (.74, 1.045), (.96, 1.06), (.96, .97), (.78, .90), (.62, .895)], head_zmax=-1.72,
    drl=[(.53, .94), (.72, .93), (.86, .965)], grille_poly=[(-.46, .72), (-.49, .90), (-.44, 1.03), (.44, 1.03), (.49, .90), (.46, .72)], bars=[.77, .83, .89, .95],
    intake=[(-.55, .52), (-.60, .635), (.60, .635), (.55, .52)], fog=(.74, .62), bumper_y=.70,
    tail=[(.50, 1.0), (.50, 1.075), (.72, 1.12), (.98, 1.14), (.98, .98), (.74, .96)], tail_zmin=2.02, handles=[(-.02, 1.09), (.92, 1.10)], mirror=(-.62, 1.28),
    lid=[(-.70, 1.52), (-.73, .72), (.73, .72), (.70, 1.52)], tail_plate=.84, crown=.045, flare=.04, roof_rails=True)

VAN = base(
    name='van', length=5.28, width=1.92, height=2.10, R=0.345, front=-1.72, rear=1.50,
    body=[(-2.50, .36, 'c'), (-2.61, .50), (-2.64, .72), (-2.60, .94), (-2.45, 1.07), (-2.1, 1.17, 'c'),
          (0, 1.18), (2.4, 1.19, 'c'), (2.60, 1.1), (2.635, .7), (2.60, .45), (2.52, .38, 'c'), (1.8, .28), (-1.8, .28)],
    cabin=[(-2.28, 1.0, 'c'), (-2.10, 1.175), (-1.82, 1.44), (-1.50, 1.74), (-1.18, 1.95), (-.80, 2.05), (0, 2.09), (1.4, 2.085), (2.25, 2.05), (2.47, 1.95), (2.55, 1.6), (2.60, 1.2), (2.60, 1.0, 'c')],
    plan=[(-2.65, .64), (-2.58, .77), (-2.42, .87), (-2.0, .93), (-1.2, .952), (1.5, .952), (2.3, .94), (2.56, .90), (2.65, .82)],
    section=[(.28, -.05), (.40, -.015), (.60, .0), (.78, -.012), (.98, .0), (1.1, -.002), (1.2, -.012), (1.4, -.03)],
    glass=[[(-1.52, 1.225), (-1.52, 1.50), (-1.17, 1.76), (-.62, 1.785), (-.62, 1.225)], [(-.50, 1.24), (-.50, 1.79), (.62, 1.79), (.62, 1.24)], [(.74, 1.24), (.74, 1.79), (2.05, 1.775), (2.16, 1.70), (2.18, 1.24)]],
    blackout=[[(-1.62, 1.19), (-1.60, 1.53), (-1.20, 1.83), (2.10, 1.835), (2.27, 1.74), (2.28, 1.195)]],
    doors=[[(-1.62, .42), (-1.64, .8), (-1.62, 1.19), (-1.60, 1.55), (-1.21, 1.87), (-.56, 1.90)], [(-.56, .36), (-.56, 1.90)], [(-.56, 1.90), (.68, 1.90), (.68, .36)]],
    sill_line=.38, screen=(.78, .70, 1.20, 1.90), backlight=(.72, .68, 1.28, 1.84), hood_z=-2.16, hood_x=.74,
    head=[(.52, .80), (.53, .95), (.74, 1.02), (.98, 1.09), (.98, .96), (.80, .82), (.62, .785)], head_zmax=-1.98,
    drl=[(.55, .81), (.72, .82), (.86, .90)], grille_poly=[(-.47, .70), (-.49, .93), (.49, .93), (.47, .70)], bars=[.75, .81, .87],
    intake=[(-.58, .40), (-.64, .55), (.64, .55), (.58, .40)], fog=(.76, .50), bumper_y=.64,
    tail=[(.80, .86), (.80, 1.42), (.99, 1.42), (.99, .86)], tail_zmin=2.36, handles=[(-.72, 1.06), (-.40, 1.06)], mirror=(-1.40, 1.30),
    lid=[(-.78, 1.93), (-.80, .62), (.80, .62), (.78, 1.93)], tail_plate=.74, crown=.03, tumble=.12, screen_crown=.13)

ALL = [PICKUP, SEDAN, HATCH, SUV, VAN]


def solid_of(s):
    side = Shape2(spline_loop(s.body), cell=.005)
    cab = Shape2(spline_loop(s.cabin), cell=.005)
    plan, sect = curve(s.plan), curve(s.section)
    zlo, zhi = s.plan[0][0], s.plan[-1][0]
    ylo, yhi = s.section[0][0], s.section[-1][0]
    belt = np.interp(0, [p[0] for p in s.body[7:10]], [p[1] for p in s.body[7:10]])
    wb = plan(0.0) + sect(belt)

    def half(z, y):
        return plan(np.clip(z, zlo, zhi)) + sect(np.clip(y, ylo, yhi))

    def lower(p):
        x, y, z = np.abs(p[..., X]), p[..., Y], p[..., Z]
        yy = y + s.crown * (x / .9) ** 2 * np.clip((y - .5 * belt) / (.5 * belt), 0, 1)
        # The nose is round in plan as well.
        f = smax(side(z, yy), x - half(z, y), .075)
        for zc in (s.front, s.rear):
            d = np.hypot(z - zc, y - s.R)
            bulge = smax(d - (s.R + s.arch + .055), x - (half(z, y) + s.flare), .035)
            bulge = smax(np.maximum(bulge, .55 - x), s.body[-1][1] + .035 - y, .03)
            f = smin(f, bulge, .05)
        return f

    def upper(p):
        x, y, z = np.abs(p[..., X]), p[..., Y], p[..., Z]
        c = cab(z - s.screen_crown * (x / .7) ** 2 * np.where(z < 0, 1, -.55), y + s.crown * .8 * (x / .7) ** 2)
        w = wb - .035 - s.tumble * np.clip(y - belt, -.3, 2) - .10 * np.clip(y - belt - .2, 0, 1) ** 2
        return smax(c, x - w, .085)

    def shell(p):
        return smin(lower(p), upper(p), .035)

    def whole(p):
        x, y, z = np.abs(p[..., X]), p[..., Y], p[..., Z]
        f = shell(p)
        for zc in (s.front, s.rear):
            well = np.maximum(np.hypot(z - zc, y - s.R) - (s.R + s.arch), s.width / 2 - .36 - x)
            f = smax(f, -well, .012)
        if s.bed:
            bx, z0, z1, y0 = s.bed
            q = np.stack([np.maximum(x - bx, 0), np.maximum(y0 - y, 0), np.maximum(np.abs(z - (z0 + z1) / 2) - (z1 - z0) / 2, 0)], -1)
            out = np.linalg.norm(q, axis=-1)
            ins = np.maximum(np.maximum(x - bx, y0 - y), np.abs(z - (z0 + z1) / 2) - (z1 - z0) / 2)
            f = smax(f, -np.where(ins > 0, out, ins), .015)
        return f
    return whole, shell, lower, upper, half


def wheel(R, width, spokes, detail=1.0):
    """Tyre with grooves, a dished alloy rim, disc and nut circle. The outside faces +x."""
    w = width / 2
    n = int(56 * detail)
    r = R * .665
    groove = lambda x: [(R, x - .008), (R - .007, x - .006), (R - .007, x + .006), (R, x + .008)]
    prof = [(r - .012, -w * .86), (r + .012, -w * .98), (R - .055, -w), (R - .018, -w * .92), (R - .004, -w * .78)]
    if detail > .6:
        for x in (-w * .45, 0, w * .45):
            prof += groove(x)
    prof += [(R - .004, w * .78), (R - .018, w * .92), (R - .055, w), (r + .012, w * .98), (r - .012, w * .86)]
    tyre = lathe(prof, n, 'rubber', ao=.85)
    lip = lathe([(r - .012, w * .86), (r - .004, w * .93), (r - .022, w * .90), (r - .040, w * .55), (r - .042, -w * .8)], n, 'rim')
    lip.ao = np.where(lip.v[:, 0] < w * .5, .35, 1)

    def star(p):
        x, y, z = p[..., 0], p[..., 1], p[..., 2]
        rad = np.hypot(y, z)
        a = np.arctan2(z, y)
        step = 2 * np.pi / spokes
        k = (a + step / 2) % step - step / 2
        # Split spokes: two arms that part towards the rim.
        across = np.abs(np.abs(rad * np.sin(k)) - .010 - rad * .115)
        arm = across - (.0125 + .010 * (rad / r))
        face = w * .80 - .055 * (1 - (rad / r) ** 2) ** 2 - .012
        f = smax(arm, np.abs(x - face) - .016, .012)
        hub = smax(rad - .062, np.abs(x - face + .004) - .022, .012)
        f = smin(f, hub, .03)
        return smax(f, rad - (r - .024), .01)
    cell = .0085 / max(detail, .35)
    spk = solid(star, (-.02, -r, -r), (w + .03, r, r), cell, 'rim', ao=False)
    spk.ao = np.clip(.45 + (spk.v[:, 0] - w * .35) / (w * .5), .4, 1)
    parts = [tyre, lip, spk]
    if detail > .6:
        disc = lathe([(r * .30, .012), (r * .82, .012), (r * .82, -.012), (r * .30, -.012)], 40, 'metal', ao=.6)
        cap = lathe([(0, w * .80 - .040), (.026, w * .80 - .043), (.030, w * .80 - .052)], 20, 'chrome')
        nuts = [rod((w * .80 - .062, .045 * np.cos(t), .045 * np.sin(t)), (w * .80 - .040, .045 * np.cos(t), .045 * np.sin(t)), .007, 'metal', 6)
                for t in np.linspace(0, 2 * np.pi, 6)[:-1]]
        parts += [disc, cap] + nuts
    return join(*parts)


def smoothed(poly, r):
    return rounded(poly, r)


def build(s, cell=None, lod=0):
    """Whole body. Far versions use a coarser mesh and leave out what would be smaller than a pixel."""
    f, shell, lower, upper, half = solid_of(s)
    L = s.length / 2 + .12
    m = solid(f, (-1.15, .12, -L), (1.15, s.height + .08, L), cell or s.cell, half=True)
    front = lambda p, n: (p[:, 2] < s.front - .1) & (n[:, 2] < -.12)
    rear = lambda p, n: (p[:, 2] > s.rear + .25) & (n[:, 2] > .2)
    flank = lambda p, n: np.abs(n[:, 0]) > .45
    zs, ys, xs = (lambda v: v[:, 2]), (lambda v: v[:, 1]), (lambda v: np.abs(v[:, 0]))

    # Wheel wells, floor and the inside of the bed first, by position.
    def dark(v):
        x = np.abs(v[:, 0])
        d = np.minimum(*[np.hypot(v[:, 2] - c, v[:, 1] - s.R) - (s.R + s.arch + .004) for c in (s.front, s.rear)])
        return np.maximum(d, x - (half(v[:, 2], v[:, 1]) + s.flare - .02))
    m = cut(m, dark, 'gap')
    floor = curve([(-3, s.body[-1][1] + .02), (3, s.body[-1][1] + .02)])
    m = cut(m, lambda v: v[:, 1] - floor(0) - .03, 'gap', lambda p, n: n[:, 1] < -.6)
    if s.bed:
        bx, z0, z1, y0 = s.bed
        bed = lambda v: np.maximum(np.maximum(np.abs(v[:, 0]) - bx - .004, np.abs(v[:, 2] - (z0 + z1) / 2) - (z1 - z0) / 2 - .004), v[:, 1] - 1.215)
        m = cut(m, bed, 'trim', lambda p, n: p[:, 1] > y0 - .05)

    # Glass, with the black border that hides the glue on real cars.
    for poly in s.blackout:
        g = smoothed(poly, .03)
        m = cut(m, lambda v: g(v[:, 2], v[:, 1]), 'trim', lambda p, n: flank(p, n) & (p[:, 1] > s.blackout[0][0][1] - .08))
    for poly in s.glass:
        g = smoothed(poly, .022)
        m = cut(m, lambda v: g(v[:, 2], v[:, 1]), 'glass', lambda p, n: flank(p, n) & (p[:, 1] > poly[0][1] - .06))
    bot, top, y0, y1 = s.screen
    for grow, name in ((.0, 'trim'), (-.032, 'glass')):
        g = smoothed([(-bot - grow, y0 - grow), (bot + grow, y0 - grow), (top + grow, y1 + grow), (-top - grow, y1 + grow)], .05)
        m = cut(m, lambda v: g(v[:, 0], v[:, 1]), name, lambda p, n: (p[:, 2] < .1) & (n[:, 2] < -.3) & (p[:, 1] > y0 - .05))
    bot, top, y0, y1 = s.backlight
    for grow, name in ((.0, 'trim'), (-.03, 'glass')):
        g = smoothed([(-bot - grow, y0 - grow), (bot + grow, y0 - grow), (top + grow, y1 + grow), (-top - grow, y1 + grow)], .05)
        m = cut(m, lambda v: g(v[:, 0], v[:, 1]), name, lambda p, n: (p[:, 2] > .6) & (n[:, 2] > .15) & (n[:, 1] > -.3) & (p[:, 1] > y0 - .05))

    g_head = smoothed(s.head, .018)
    in_front = lambda p, n: (p[:, 2] < s.head_zmax) & (n[:, 1] < .93)
    m = cut(m, lambda v: g_head(np.abs(v[:, 0]), v[:, 1]), 'head', in_front)
    g_tail = smoothed(s.tail, .015)
    m = cut(m, lambda v: g_tail(np.abs(v[:, 0]), v[:, 1]), 'tail', lambda p, n: (p[:, 2] > s.tail_zmin) & (n[:, 1] < .8))
    lens = m.having('head').painted('lens')
    g_gr = smoothed(s.grille_poly, .03)
    g_in = smoothed(s.intake, .03)
    m = cut(m, lambda v: g_gr(v[:, 0], v[:, 1]) - .022, 'chrome' if s.kind == 'car' else 'trim', front)
    m = cut(m, lambda v: g_gr(v[:, 0], v[:, 1]), 'gap', front)
    m = cut(m, lambda v: g_in(v[:, 0], v[:, 1]) - .03, 'trim', front)
    m = cut(m, lambda v: g_in(v[:, 0], v[:, 1]), 'gap', front)
    fx, fy = s.fog
    m = cut(m, lambda v: np.hypot((np.abs(v[:, 0]) - fx) * .75, v[:, 1] - fy) - .062, 'trim', front)
    # Black lower edge all round, as on most working cars.
    m = cut(m, lambda v: v[:, 1] - (s.sill_line - .012), 'trim', lambda p, n: (n[:, 1] > -.75) & flank(p, n) & (p[:, 2] > s.front + s.R) & (p[:, 2] < s.rear - s.R))

    # Panel gaps: narrow bands, sunk and darkened.
    bands = []
    for l in s.doors:
        bands.append((line_band(smooth_line(l), .0095), zs, ys, flank))
    zc = s.hood_z
    hood = [(0, zc - .015), (.35, zc - .012), (s.hood_x, zc - .06), (s.hood_x + .035, zc - .30), (s.hood_x + .02, (zc + s.head_zmax) / 2 - .2), (s.hood_x - .04, s.head_zmax - .2)]
    bands.append((line_band(smooth_line(hood), .010), xs, zs, lambda p, n: (n[:, 1] > .45) & (p[:, 2] < zc + .05)))
    nose = s.head[0][1] + .13
    bands.append((line_band([(0, nose), (s.head[0][0] + .06, nose)], .008), xs, ys, front))
    bands.append((line_band([(s.head[-2][0], s.bumper_y), (s.head[4][0] + .1, s.bumper_y + .02)], .006), xs, ys, front))
    bands.append((line_band([(s.front - s.R - .4, s.bumper_y + .02), (s.front - s.R - .06, s.bumper_y + .015)], .006), zs, ys, flank))
    lid = s.bed and s.tailgate or s.lid
    bands.append((line_band(smooth_line([(abs(a), b) for a, b in lid[:2]]) if s.bed else [(abs(a), b) for a, b in lid[:2]], .008), xs, ys, rear))
    bands.append((line_band([(0, lid[1][1]), (abs(lid[1][0]), lid[1][1])], .008), xs, ys, rear))
    if s.bed:
        bands.append((line_band([(0, lid[0][1]), (abs(lid[0][0]), lid[0][1])], .008), xs, ys, rear))
        bands.append((line_band([(1.185, .46), (1.185, 1.3)], .016), zs, ys, flank))
    bands.append((line_band([(s.rear + .02, s.fuel[1]) if hasattr(s, 'fuel') else (s.rear - .10, s.sill_line + .50)] * 1 + [(s.rear + .06, s.sill_line + .50), (s.rear + .06, s.sill_line + .66), (s.rear - .10, s.sill_line + .66), (s.rear - .10, s.sill_line + .50)], .005), zs, ys, lambda p, n: (n[:, 0] < -.6)))
    for band, a, b, where in bands if not lod else []:
        only_body = lambda p, n, where=where: where(p, n)
        keep = m.part.copy()
        m2 = cut(m, lambda v: band(a(v), b(v)), 'metal', only_body)
        m = m2
    m = sink(m, 'metal', .007, 'gap', .35)
    if lod:
        P = [m]
        mz, my = s.mirror
        for side in (1, -1):
            c = find(shell, (side * 1.3, my, mz), (-side, 0, 0))
            P.append(slab(c + [side * .15, .05, -.02], (.10, .07, .05), 'paint'))
        for z, y in ((-1, np.mean([p[1] for p in s.intake]) + .02), (1, s.tail_plate)):
            c = find(shell, (0, y, z * (s.length / 2 + .4)), (0, 0, -z))
            P.append(slab(c + [0, 0, z * .006], (.17, .056, .006), 'plate'))
        if s.bed:
            P.append(slab((0, .565, 2.66), (.80, .062, .075), 'chrome'))
        P.append(slab((0, s.body[-1][1] - .02, 0), (.5, .05, s.length / 2 - .5), 'gap', .4))
        return dict(body=join(*P), glasses=[], f=f, shell=shell)
    m = sink(m, 'head', .05, 'chrome', .55)
    parts = [m, lens]
    # Grille and intake: sunk backing with bars that follow the nose.
    def across(y, w, n=17):
        return [find(shell, (x, y, -s.length / 2 - .4), (0, 0, 1)) for x in np.linspace(-w, w, n)]
    for region, poly in (('grille', s.grille_poly), ('intake', s.intake)):
        xs_ = [abs(a) for a, _ in poly]; ys_ = [b for _, b in poly]
        rows = s.bars if region == 'grille' else [(min(ys_) + max(ys_)) / 2]
        for y in rows:
            lim = np.interp(y, sorted(ys_)[::1], [min(xs_)] * len(ys_)) - .012
            pts = across(y, lim)
            for a, b in zip(pts, pts[1:]):
                a, b = a + [0, 0, .016], b + [0, 0, .016]
                parts.append(rod(a, b, .0105 if region == 'grille' else .008, 'trim' if region == 'intake' or s.kind != 'car' else 'chrome', 8, .85))
    moved = m
    front_gap = (moved.part == PART['gap']) & (moved.v[:, 2] < s.front - s.R - s.arch - .02) & (np.abs(moved.v[:, 0]) < .68) & (moved.v[:, 1] > s.sill_line - .05) & (moved.n[:, 2] < -.12)
    in_open = (g_gr(moved.v[:, 0], moved.v[:, 1]) < .002) | (g_in(moved.v[:, 0], moved.v[:, 1]) < .002)
    moved.v[front_gap & in_open, 2] += .045
    moved.ao[front_gap & in_open] *= .4

    # Lamp insides: projector, reflector ring and a light strip under the clear lens.
    hx = np.mean([p[0] for p in s.head]); hy = np.mean([p[1] for p in s.head])
    for side in (1, -1):
        for dx, r in ((-.075, .034), (.055, .034)):
            c = find(shell, (side * (hx + dx), hy, -s.length / 2 - .4), (0, 0, 1))
            parts += [rod(c + [0, 0, .012], c + [0, 0, .06], r, 'metal', 20, .7), rod(c + [0, 0, .010], c + [0, 0, .02], r * .78, 'head', 20)]
        strip = [find(shell, (side * x, y + .012, -s.length / 2 - .4), (0, 0, 1)) + [0, 0, .010] for x, y in smooth_line(s.drl, .04)]
        parts += [rod(a, b, .0055, 'head', 6) for a, b in zip(strip, strip[1:])]
        c = find(shell, (side * fx, fy, -s.length / 2 - .4), (0, 0, 1))
        parts += [rod(c + [0, 0, -.004], c + [0, 0, .03], .036, 'chrome', 18, .8), rod(c + [0, 0, -.007], c, .030, 'head', 18)]
    # Door handles in shallow cups.
    for z, y in s.handles:
        for side in (1, -1):
            c = find(shell, (side * 1.3, y, z), (-side, 0, 0))
            a, b = c + [side * .022, 0, -.075], c + [side * .022, .004, .075]
            parts += [rod(a, b, .0115, 'paint', 10), rod(a + [-side * .024, 0, .006], a + [0, 0, .006], .010, 'paint', 8), rod(b + [-side * .024, 0, -.006], b + [0, 0, -.006], .010, 'paint', 8)]
    # Mirrors: body-coloured housing on a black foot, with the glass as a part of its own.
    mz, my = s.mirror
    glasses = []
    for side in (1, -1):
        c = find(shell, (side * 1.3, my, mz), (-side, 0, 0))
        o = c + [side * .155, .055, -.01]
        tall = .083 if s.name in ('pickup', 'suv', 'van') else .068

        def cup(p, o=o, tall=tall):
            q = p - o
            q = np.stack([q[..., 0] / .115, q[..., 1] / tall, np.where(q[..., 2] < 0, q[..., 2] / .085, q[..., 2] / .05)], -1)
            e = (np.sum(np.abs(q) ** 2.6, -1) ** (1 / 2.6) - 1) * tall
            return smax(e, p[..., 2] - (o[2] + .030), .012)
        h = solid(cup, o - [.14, .11, .11], o + [.14, .11, .08], .010, 'paint')
        h = cut(h, lambda v: v[:, 1] - (o[1] - tall * .55), 'trim')
        k = np.linspace(0, 2 * np.pi, 28, endpoint=False)
        sup = lambda t: (np.sign(np.cos(t)) * np.abs(np.cos(t)) ** .7 * .098, np.sign(np.sin(t)) * np.abs(np.sin(t)) ** .7 * tall * .84)
        ring = np.array([[o[0] + sup(t)[0], o[1] + sup(t)[1], o[2] + .0325] for t in k])
        v = np.vstack([[o[0], o[1], o[2] + .0325], ring])
        tri = np.array([[0, i + 1, (i + 1) % 28 + 1] for i in range(28)])
        uv = np.stack([(v[:, 0] - o[0]) / .196 + .5, (v[:, 1] - o[1]) / (tall * 1.68) + .5], 1)
        mg = Mesh(v, np.tile([0, 0, 1.], (29, 1)), tri, np.full(29, PART['mirror']), np.ones(29), uv)
        glasses.append(mg)
        parts += [h, rod(c + [-side * .03, .0, 0], o + [-side * .05, -.045, 0], .022, 'trim', 10)]
        parts.append(rod(o + [side * .085, .0, -.050], o + [side * .108, .004, -.012], .008, 'signal', 8))
    # Plates, aerial, wipers' base, exhaust, frame.
    c = find(shell, (0, np.mean([p[1] for p in s.intake]) + .02, -s.length / 2 - .4), (0, 0, 1))
    parts.append(slab(c + [0, 0, -.006], (.17, .056, .006), 'plate'))
    c = find(shell, (0, s.tail_plate, s.length / 2 + .4), (0, 0, -1))
    parts.append(slab(c + [0, 0, .006], (.17, .056, .006), 'plate'))
    parts.append(slab(c + [0, .085, .012], (.20, .014, .02), 'trim', 1, .006))
    floor_y = s.body[-1][1]
    for side in (1, -1):
        parts.append(slab((side * .42, floor_y - .035, 0), (.04, .045, s.length / 2 - .55), 'gap', .4))
        parts.append(rod((side * .35, s.R, s.rear), (side * (s.width / 2 - .22), s.R, s.rear), .04, 'gap', 10, .4))
        parts.append(rod((side * .3, s.R - .02, s.front), (side * (s.width / 2 - .22), s.R, s.front), .028, 'gap', 10, .4))
        parts.append(rod((side * .52, s.R + .02, s.rear + .06), (side * .50, s.R + .34, s.rear + .1), .035, 'metal', 10, .4))
    parts.append(rod((-.42, floor_y + .0, .4), (-.52, floor_y + .02, s.length / 2 - .06), .03, 'metal', 12, .5))
    parts.append(slab((0, s.R - .01, s.rear), (.11, .12, .13), 'gap', .4, .05))
    if s.bed:
        c = find(shell, (0, .66, s.length / 2 + .4), (0, 0, -1))
        parts.append(solid(lambda p: box(p, (0, .565, 2.66), (.80, .062, .075), .03), (-.85, .46, 2.55), (.85, .66, 2.78), .016, 'chrome'))
        parts.append(rod((-.09, 1.13, 2.655), (.09, 1.13, 2.655), .014, 'trim', 10))
        for side in (1, -1):
            pts = [find(shell, (side * .815, 1.6, z), (0, -1, 0)) + [0, .004, 0] for z in np.linspace(1.24, 2.50, 8)]
            for a, b in zip(pts, pts[1:]):
                parts += [rod(a + [side * k, 0, 0], b + [side * k, 0, 0], .012, 'trim', 8) for k in (-.025, 0, .025)]
        for x in np.linspace(-.64, .64, 11):
            parts.append(slab((x, .726, 1.89), (.022, .006, .64), 'trim', .55))
        # Hoop behind the cab.
        for a, b in (((-.72, 1.25, 1.33), (-.60, 1.62, 1.27)), ((-.60, 1.62, 1.27), (.60, 1.62, 1.27)), ((.60, 1.62, 1.27), (.72, 1.25, 1.33))):
            parts.append(rod(a, b, .030, 'trim', 14))
        for side in (1, -1):
            parts.append(rod((side * .955, .43, -.92), (side * .955, .43, .92), .036, 'trim', 12, .8))
            for z in (-.6, .6):
                parts.append(rod((side * .6, .45, z), (side * .95, .43, z), .018, 'trim', 8, .5))
    if s.roof_rails:
        for side in (1, -1):
            pts = [find(shell, (side * .60, 2.2, z), (0, -1, 0)) + [0, .035, 0] for z in np.linspace(-.05, 1.75, 9)]
            parts += [rod(a, b, .014, 'chrome', 8) for a, b in zip(pts, pts[1:])]
            for q in (pts[0], pts[4], pts[-1]):
                parts.append(rod(q, q - [0, .05, 0], .015, 'trim', 8))
    c = find(shell, (0, s.height + .4, .75 if s.bed else .9), (0, -1, 0))
    fin = solid(lambda p: smax(np.hypot(p[..., 0] - c[0], 0) - .016 * (1.25 - (p[..., 1] - c[1]) / .06), smax((p[..., 1] - c[1]) - .055 * np.clip((p[..., 2] - c[2] + .10) / .14, 0, 1), np.abs(p[..., 2] - c[2]) - .09, .01), .01), c - [.05, .03, .12], c + [.05, .08, .12], .008, 'trim')
    parts.append(fin)
    # Rain gutter arms of the wipers lie on the cowl; the moving blades belong to the game.
    body = join(*parts)
    return dict(body=body, glasses=glasses, f=f, shell=shell, upper=upper, lower=lower)

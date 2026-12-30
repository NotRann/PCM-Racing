"""Generates the tiling surface textures of the game. Everything is computed; no photograph is used.

usage: python make.py   (numpy, scipy, pillow)
"""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

OUT = Path(__file__).resolve().parents[2] / 'public/assets/textures'
N = 1024
rng = np.random.default_rng(2612)
yy, xx = np.mgrid[0:N, 0:N] / N


def noise(cells, octaves=4, gain=.5, squeeze=(1, 1)):
    """Tiling fractal noise, 0-1."""
    out = np.zeros((N, N))
    amp, total = 1.0, 0
    for o in range(octaves):
        cy, cx = max(1, int(cells * 2 ** o * squeeze[0])), max(1, int(cells * 2 ** o * squeeze[1]))
        g = rng.random((cy, cx))
        out += amp * map_coordinates(g, [yy * cy, xx * cx], order=3, mode='grid-wrap')
        total += amp
        amp *= gain
    out /= total
    lo, hi = np.percentile(out, [.5, 99.5])
    return np.clip((out - lo) / (hi - lo), 0, 1)


def cells(count, stretch=0.0):
    """Distances to the nearest and second nearest of random points, and the nearest one's number."""
    p = rng.random((count, 2))
    q = np.stack([yy, xx], -1)
    if stretch:
        q = (q + stretch * np.stack([noise(9), noise(9)], -1)) % 1
    d, i = cKDTree(p, boxsize=1).query(q.reshape(-1, 2) % 1, k=2)
    return d[:, 0].reshape(N, N) * count ** .5, d[:, 1].reshape(N, N) * count ** .5, i[:, 0].reshape(N, N)


def normal(height, strength):
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strength
    n = np.stack([-dx, dy, np.ones_like(dx)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True) * .5 + .5


def save(name, a, quality):
    Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(OUT / f'{name}.webp', quality=quality, method=6)
    print(name, (OUT / f'{name}.webp').stat().st_size // 1024, 'kB')


def grow_crack(width, wander, start, heading, length, out, branch=.0):
    """A random walk that stays on the tile's torus, drawn with soft edges."""
    p = np.array(start, float)
    a = heading
    for _ in range(int(length)):
        a += rng.normal(0, wander)
        a += (heading - a) * .06
        p += [np.sin(a), np.cos(a)]
        w = width * (.6 + .8 * rng.random())
        r = int(np.ceil(w)) + 1
        for dy in range(-r, r + 1):
            for dx in range(-r, r + 1):
                iy, ix = int(p[0]) + dy, int(p[1]) + dx
                d = np.hypot(iy - p[0], ix - p[1])
                v = np.clip(w - d + .5, 0, 1)
                out[iy % N, ix % N] = max(out[iy % N, ix % N], v)
        if branch and rng.random() < branch:
            grow_crack(width * .7, wander * 1.3, p, a + rng.choice([-1, 1]) * rng.uniform(.6, 1.3), length * .25, out)


def asphalt():
    # 1.4 m of worn dense asphalt: stones of 5-14 mm in dark binder, some polished, some torn out.
    d1, d2, i1 = cells(15000, .004)
    s1, s2, i2 = cells(52000)
    big = np.clip((d2 - d1) * 2.6, 0, 1) ** .7
    small = np.clip((s2 - s1) * 2.2, 0, 1)
    shown = rng.random(15000)[i1] < .52
    lift = rng.random(15000)[i1]
    height = np.where(shown, .45 + .4 * lift * big, .30 + .22 * small) * (.86 + .14 * noise(60, 3))
    torn = (rng.random(15000)[i1] > .985) & (noise(6) > .45)
    height = np.where(torn, .12, height)
    height = gaussian_filter(height, .7, mode='wrap')
    shade = np.where(shown, .42 + .5 * rng.random(15000)[i1] ** 1.6, .22 + .16 * rng.random(52000)[i2])
    shade *= .72 + .28 * np.clip(height * 1.8, 0, 1)
    shade = shade * (.86 + .28 * noise(5))
    warm = rng.random(15000)[i1]
    rough = np.where(shown, .62 + .2 * rng.random(15000)[i1], .9)
    save('asphalt', np.stack([shade, np.clip(height * 1.15, 0, 1), rough * .8 + warm * .2], -1), 86)
    save('asphalt-normal', normal(height, 5.5), 90)


def wear():
    # 12.8 m x 12.8 m of damage: R cracks, G tar-sealed joints and patches' rims, B oil and dirt, all sparse.
    fine = np.zeros((N, N))
    for _ in range(7):
        grow_crack(.9, .16, rng.random(2) * N, np.pi / 2 + rng.normal(0, .12), rng.uniform(300, 900), fine, .006)
    for _ in range(6):
        grow_crack(.8, .2, rng.random(2) * N, rng.normal(0, .15), rng.uniform(90, 300), fine, .01)
    d1, d2, _ = cells(1500, .02)
    crazed = np.clip(1 - (d2 - d1) * 9, 0, 1) * np.clip((noise(3, 3) - .74) * 7, 0, 1)
    fine = np.maximum(gaussian_filter(fine, .5, mode='wrap') * 1.2, crazed * .85)
    seal = np.zeros((N, N))
    for _ in range(3):
        grow_crack(3.4, .05, rng.random(2) * N, np.pi / 2 + rng.normal(0, .04), rng.uniform(260, 700), seal)
    grow_crack(3.0, .04, rng.random(2) * N, 0, 420, seal)
    seal = gaussian_filter(seal, .7, mode='wrap')
    spots = np.zeros((N, N))
    for _ in range(170):
        c, r = rng.random(2), rng.uniform(.002, .012) * rng.choice([1, 1, 2.2])
        dy, dx = (yy - c[0] + .5) % 1 - .5, (xx - c[1] + .5) % 1 - .5
        spots = np.maximum(spots, np.clip(1.4 - np.hypot(dy * .7, dx) / r, 0, 1) * rng.uniform(.3, .9))
    spots *= .5 + .8 * noise(40, 3)
    save('road-wear', np.stack([fine, seal, np.clip(gaussian_filter(spots, 1.1, mode='wrap'), 0, 1)], -1), 88)


def concrete():
    # 3.2 m of cast concrete: cement skin, air holes, faint boards and hairlines.
    base = .5 * noise(4, 5) + .32 * noise(22, 4) + .18 * noise(130, 2)
    d1, _, i = cells(5200)
    size = rng.random(5200)[i] ** 6
    holes = np.clip((size * .34 - d1) * 9, 0, 1) * (noise(5) > .35)
    board = np.abs(((xx * 8) % 1) - .5)
    seam = np.clip((board - .489) * 90, 0, 1)
    hair = np.zeros((N, N))
    for _ in range(9):
        grow_crack(.55, .22, rng.random(2) * N, rng.random() * 6.28, rng.uniform(80, 420), hair)
    hair = gaussian_filter(hair, .45, mode='wrap')
    tone = np.clip(.30 + .62 * base - holes * .5 - seam * .10 - hair * .42 + (np.floor(xx * 8) % 3 - 1) * .035, 0, 1)
    height = .55 + .22 * noise(150, 2) + .2 * base - holes * .5 - seam * .16 - hair * .25
    save('concrete', np.stack([tone, np.clip(1 - holes - hair * .4, 0, 1), noise(3, 5)], -1), 86)
    save('concrete-normal', normal(gaussian_filter(height, .6, mode='wrap'), 3.4), 90)


def streaks():
    # What rain leaves on walls, 8 m wide and 4 m high: R grey runs, G rust, B green and black growth.
    def runs(count, wide, long, bias=0.0):
        out = np.zeros((N, N))
        for _ in range(count):
            c, w = rng.random(), rng.uniform(*wide)
            l = rng.uniform(*long)
            top = rng.uniform(0, bias) if bias else 0
            x = (xx - c + .5 + (noise1[int(c * N)] - .5) * .004) % 1 - .5
            y = 1 - yy - top
            body = np.clip(1 - np.abs(x) / w, 0, 1) ** .8 * np.clip(1 - y / l, 0, 1) ** .7 * (y >= 0)
            out = np.maximum(out, body * rng.uniform(.35, 1))
        return out
    noise1 = rng.random(N)
    ragged = noise(18, 4, squeeze=(.12, 3))
    grey = np.clip(runs(120, (.002, .012), (.15, .95)) * (.35 + ragged), 0, 1) * .75 + .35 * ragged * np.clip(yy * 1.3 - .1, 0, 1)
    rust = runs(13, (.0015, .006), (.12, .6), .5) * (.4 + .8 * ragged)
    growth = np.clip((noise(7, 5) * .7 + .6 * np.clip(1 - (1 - yy) * 5, 0, 1) - .72) * 3, 0, 1) * (.4 + ragged)
    save('streaks', np.stack([np.clip(grey, 0, 1), np.clip(rust, 0, 1), np.clip(growth, 0, 1)], -1), 86)


def cabin():
    # 10 cm of grained plastic and leather, and 4 cm of woven cloth, as normals.
    d1, d2, _ = cells(2600, .01)
    grain = np.clip((d2 - d1) * 2.4, 0, 1) ** .5 * .8 + noise(90, 2) * .2
    save('grain-normal', normal(gaussian_filter(grain, 1.0, mode='wrap'), 3.2), 88)
    n = 44
    u, v = xx * n, yy * n
    over = (np.floor(u) + np.floor(v)) % 2
    a = np.abs(np.sin(np.pi * u)) ** .6 * (.75 + .25 * np.sin(2 * np.pi * v * 5))
    b = np.abs(np.sin(np.pi * v)) ** .6 * (.75 + .25 * np.sin(2 * np.pi * u * 5))
    weave = np.where(over > 0, a, b) * (.85 + .3 * noise(60, 2))
    save('weave-normal', normal(gaussian_filter(weave, 1.2, mode='wrap'), 4.0), 88)


OUT.mkdir(parents=True, exist_ok=True)
asphalt(); wear(); concrete(); streaks(); cabin()

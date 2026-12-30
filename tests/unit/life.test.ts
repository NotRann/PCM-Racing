import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { LifeData } from '../../src/life/lifeData';
import { Path, STRIDE, StreetLife, busyness, walker } from '../../src/life/streetLife';
import { StreetTraffic } from '../../src/life/streetTraffic';
import { framesAt } from '../../src/rendering/people';
import { QUALITY } from '../../src/rendering/quality';
import { parseSectorId, sectorOrigin } from '../../src/world/sectorGrid';
import { buildBangkokWorld } from '../../world-data/bkk-ddm-01/world';

const world = buildBangkokWorld();
const { life } = world;

/** Outlines of everything solid enough that nobody walks or drives through it. */
const buildings = [...world.tiles.values()].flatMap((t) =>
  (t.scenery?.buildings ?? []).map((b) => {
    const origin = sectorOrigin(parseSectorId(t.id));
    const ring: [number, number][] = [];
    for (let i = 0; i < b.ring.length; i += 2) {
      ring.push([b.ring[i] + origin.x, b.ring[i + 1] + origin.z]);
    }
    const xs = ring.map((p) => p[0]);
    const zs = ring.map((p) => p[1]);
    return { ring, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) }; // prettier-ignore
  }),
);
const insideBuilding = (x: number, z: number) =>
  buildings.some(({ ring, x0, x1, z0, z1 }) => {
    if (x < x0 || x > x1 || z < z0 || z > z1) return false;
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [[ax, az], [bx, bz]] = [ring[i], ring[j]];
      if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit;
    }
    return hit;
  });
const along = (path: number[], step: number, closed = false) => {
  const p = new Path(path, closed);
  return Array.from({ length: Math.ceil(p.length / step) }, (_, i) => p.place(i * step));
};

describe('street life of the Bangkok world', () => {
  it('has people and vehicles, the same at every build', () => {
    expect(life.walks.length).toBeGreaterThan(40);
    expect(life.spots.length).toBeGreaterThan(150);
    expect(life.rides.length).toBeGreaterThan(10);
    expect(JSON.stringify(buildBangkokWorld().life)).toBe(JSON.stringify(life));
  }, 30_000);

  it('keeps people out of buildings', () => {
    const points = life.walks.flatMap((w) => along(w.path, 1.5));
    expect(points.length).toBeGreaterThan(2000);
    expect(points.filter((p) => insideBuilding(p.x, p.z))).toEqual([]);
    expect(life.spots.filter((s) => insideBuilding(s.at[0], s.at[2]))).toEqual([]);
  });

  it('keeps street vehicles out of buildings and off every road one can drive on', () => {
    const lanes = world.traffic.lanes.map((l) => l.points);
    for (const r of life.rides) {
      const points = along(r.path, 4, true);
      expect(points.filter((p) => insideBuilding(p.x, p.z))).toEqual([]);
      for (const p of points) {
        for (const lane of lanes) {
          for (let i = 0; i < lane.length; i += 3) {
            const near = Math.hypot(lane[i] - p.x, lane[i + 2] - p.z) < 1.5 && Math.abs(lane[i + 1] - p.y) < 2; // prettier-ignore
            if (near) throw new Error(`a street vehicle reaches the lane at ${p.x}, ${p.z}`);
          }
        }
      }
    }
  }, 30_000);

  it('puts nobody twice at one place', () => {
    const seen = new Set(life.spots.map((s) => s.at.slice(0, 3).map((v) => v.toFixed(1)).join())); // prettier-ignore
    expect(seen.size).toBe(life.spots.length);
  });
});

const straight: LifeData = {
  walks: [{ path: [0, 0, 0, 100, 0, 0] }, { path: [0, 0, 9, 100, 0, 9] }],
  spots: [
    { kind: 'cook', at: [10, 0, 5, 1] },
    { kind: 'phone', at: [20, 0, 5, 2] },
  ],
  rides: [{ path: [0, 0, 0, 200, 0, 0, 200, 0, 60, 0, 0, 60], speed: 7 }],
};

describe('people on foot', () => {
  it('depend on the time alone', () => {
    const view = { x: 40, y: 1, z: 0 };
    const [a, b] = [new StreetLife(straight, 1, 200), new StreetLife(straight, 1, 200)];
    for (let t = 0; t < 50; t++) a.around(view, t, 1, 99);
    expect(a.around(view, 1234.5, 1, 99)).toEqual(b.around(view, 1234.5, 1, 99));
  });

  it('move steadily, and their feet keep to the ground', () => {
    const path = new Path(straight.walks[0].path);
    for (const seed of [1, 2, 3]) {
      let before = walker(path, seed, 0);
      for (let t = 0.05; t < 300; t += 0.05) {
        const now = walker(path, seed, t);
        const step = Math.hypot(now.x - before.x, now.z - before.z);
        // Never faster than a brisk walk, also when turning round.
        expect(step).toBeLessThan(0.05 * 1.6 + 0.03);
        if (now.clip === 'walk' && before.clip === 'walk' && now.phase > before.phase) {
          // One round of the walk covers one stride.
          expect((now.phase - before.phase) * STRIDE).toBeCloseTo(step, 2);
        }
        before = now;
      }
    }
  });

  it('are fewer at night, in rain and on lower settings, and never too many', () => {
    expect(busyness(12, 0)).toBe(1);
    expect(busyness(3, 0)).toBeLessThan(0.2);
    expect(busyness(12, 1)).toBeLessThan(0.5);
    const [x, , z] = life.spots[0].at;
    const view = { x, y: 1, z };
    const count = (q: 'low' | 'medium' | 'high', busy = 1) =>
      new StreetLife(life, QUALITY[q].life, QUALITY[q].lifeRange).around(view, 500, busy, 220).length; // prettier-ignore
    expect(count('high')).toBeGreaterThan(count('low'));
    expect(count('high')).toBeGreaterThanOrEqual(count('high', 0.2));
    expect(new StreetLife(life, 1, 1e5).around(view, 500, 1, 60)).toHaveLength(60);
  });

  it('plays its movements in a loop', () => {
    expect(framesAt([24, 12], 0)).toEqual([24, 25, 0]);
    const [a, b, k] = framesAt([24, 12], 11.5 / 12);
    expect([a, b]).toEqual([35, 24]);
    expect(k).toBeCloseTo(0.5);
    expect(framesAt([0, 24], 1.25)).toEqual(framesAt([0, 24], 0.25));
  });
});

describe('vehicles on closed streets', () => {
  it('keep their number, their distance and their line', () => {
    const t = new StreetTraffic(straight, 1, 150);
    const view = { x: 50, y: 1, z: 0 };
    t.step(0.05, view);
    const count = t.vehicles.length;
    expect(count).toBeGreaterThan(2);
    for (let i = 0; i < 6000; i++) t.step(0.05, view);
    expect(t.vehicles).toHaveLength(count);
    expect(new Set(t.vehicles.map((v) => v.id)).size).toBe(count);
    const s = t.vehicles.map((v) => v.s).sort((a, b) => a - b);
    s.forEach((v, i) => expect(i === 0 ? 99 : v - s[i - 1]).toBeGreaterThan(2.5));
  });

  it('are forgotten out of range, however often one comes back', () => {
    const t = new StreetTraffic(life, 1, 170);
    const places = life.rides.map((r) => ({ x: r.path[0], y: 1, z: r.path[2] }));
    const first = places.map((p) => {
      t.clear();
      t.step(0.05, p);
      return t.vehicles.length;
    });
    for (let round = 0; round < 4; round++) {
      for (const p of places) {
        t.step(0.05, { x: 1e6, y: 0, z: 0 });
        expect(t.vehicles).toEqual([]);
        t.step(0.05, p);
      }
    }
    t.clear();
    t.step(0.05, places[0]);
    expect(t.vehicles).toHaveLength(first[0]);
  });
});

/** Points of one part of a model, in metres. */
function points(file: string, part: string): [number, number, number][] {
  const b = readFileSync(`public/assets/${file}`);
  const size = b.readUInt32LE(12);
  const g = JSON.parse(b.subarray(20, 20 + size).toString());
  const node = g.nodes.find((n: { name: string }) => n.name === part);
  const a = g.accessors[g.meshes[node.mesh].primitives[0].attributes.POSITION];
  const v = g.bufferViews[a.bufferView];
  const s = node.scale ?? [1, 1, 1];
  const o = node.translation ?? [0, 0, 0];
  const at = 28 + size + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const word = a.componentType === 5126 ? 4 : 2;
  const stride = v.byteStride ?? word * 3;
  return Array.from({ length: a.count }, (_, i) => {
    const read = (k: number) => {
      const p = at + i * stride + k * word;
      if (word === 4) return b.readFloatLE(p);
      return b.readInt16LE(p) / (a.normalized ? 32767 : 1);
    };
    return [0, 1, 2].map((k) => read(k) * s[k] + o[k]) as [number, number, number];
  });
}
const nearest = (list: [number, number, number][], x: number, y: number, z: number) =>
  Math.min(...list.map((p) => Math.hypot(p[0] - x, p[1] - y, p[2] - z)));

describe('drivers and riders', () => {
  it('have both hands on the wheel and a head below the roof', () => {
    const driver = points('people/driver.glb', 'body-0');
    // The rim of the steering wheel, 18 cm around its hub.
    for (const side of [-1, 1]) {
      expect(nearest(driver, side * 0.17, 0.32, -0.41)).toBeLessThan(0.09);
    }
    const high = Math.max(...driver.map((p) => p[1]));
    for (const kind of ['sedan', 'hatchback', 'suv', 'pickup', 'van']) {
      const b = readFileSync(`public/assets/vehicles/${kind}.glb`);
      const g = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
      const { seat, height } = g.scenes[0].extras as { seat: number[]; height: number };
      // Thailand drives on the left, so the driver sits on the right.
      expect(seat[0], kind).toBeGreaterThan(0.25);
      expect(seat[1] + high, kind).toBeLessThan(height - 0.01);
      expect(seat[1] + high, kind).toBeGreaterThan(height - 0.4);
    }
  });

  it('sit on the motorcycle with hands at the bars and feet above the road', () => {
    const machine = points('vehicles/motorcycle.glb', 'body-0');
    for (const file of ['rider', 'rider-visor']) {
      const rider = points(`people/${file}.glb`, 'body-0');
      expect(Math.min(...rider.map((p) => p[1]))).toBeGreaterThan(0.03);
      for (const side of [-1, 1]) {
        const hands = rider.filter((p) => p[0] * side > 0.22 && p[2] < -0.2 && p[1] > 0.75);
        expect(hands.length, file).toBeGreaterThan(20);
        const reach = Math.min(...hands.map((p) => nearest(machine, ...p)));
        expect(reach, file).toBeLessThan(0.05);
      }
      // One body: nothing floats on its own above or beside it.
      const heights = rider.map((p) => p[1]).sort((a, b) => a - b);
      heights.forEach((h, i) => i > 0 && expect(h - heights[i - 1]).toBeLessThan(0.03));
    }
  });
});

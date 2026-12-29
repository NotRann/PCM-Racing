import { describe, expect, it } from 'vitest';
import { compileNetwork } from '../../src/roads/compileNetwork';
import { decimateFrames, sliceFrames } from '../../src/roads/frames';
import { laneCenterOffset, laneMarkings, type RoadNetwork } from '../../src/roads/model';
import { SplineCurve, roadCurve } from '../../src/roads/referenceCurve';
import { RoadSurfaceIndex } from '../../src/roads/roadSurfaceIndex';
import { buildSectorMeshes, type MeshData } from '../../src/roads/sectorMesh';
import { validateNetwork } from '../../src/roads/validateNetwork';
import { parseSectorId, sectorOrigin } from '../../src/world/sectorGrid';
import { validateWorld } from '../../src/world/validateWorld';
import { engineeringTestNetwork } from '../../world-data/engineering-test-01/network';

const world = compileNetwork(engineeringTestNetwork);
const edit = (change: (n: RoadNetwork) => void): RoadNetwork => {
  const copy = structuredClone(engineeringTestNetwork);
  change(copy);
  return copy;
};
const codes = (n: RoadNetwork) => validateNetwork(n).map((i) => i.code);
const road = (n: RoadNetwork, id: string) => n.roads.find((r) => r.id === id)!;
const loadedIndex = () => {
  const index = new RoadSurfaceIndex();
  world.tiles.forEach((t) => index.activateSector(t));
  return index;
};
const O = engineeringTestNetwork.origin;
const toWorld = (east: number, north: number) => ({ x: O.east + east, z: -(O.north + north) });

describe('reference curves', () => {
  it('measures a circular arc by horizontal distance', () => {
    const points = Array.from({ length: 19 }, (_, i) => {
      const a = (i / 18) * (Math.PI / 2);
      return { x: 200 * Math.sin(a), y: i, z: 200 * Math.cos(a) };
    });
    const curve = new SplineCurve(points, { x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: -1 });
    expect(Math.abs(curve.length - 100 * Math.PI)).toBeLessThan(0.05);
    const mid = curve.sample(curve.length / 2);
    expect(Math.hypot(mid.position.x, mid.position.z)).toBeCloseTo(200, 1);
    expect(Math.hypot(mid.tangent.x, mid.tangent.y, mid.tangent.z)).toBeCloseTo(1, 9);
  });

  it('rejects degenerate input', () => {
    const p = { x: 0, y: 0, z: 0 };
    expect(() => new SplineCurve([p])).toThrow(RangeError);
    expect(() => new SplineCurve([p, { ...p, y: 5 }])).toThrow(RangeError);
  });
});

describe('road cross-sections', () => {
  it('derives left-hand-traffic markings from lanes', () => {
    const arterial = road(engineeringTestNetwork, 'AR-1').section;
    expect(laneMarkings(arterial).map((m) => m.style)).toEqual([
      'solid-white',
      'dashed-white',
      'solid-yellow',
      'dashed-white',
      'solid-white',
    ]);
    expect(laneCenterOffset(arterial, 1)).toBeCloseTo(-4.875);
    expect(laneCenterOffset(arterial, 4)).toBeCloseTo(4.875);
  });
});

describe('network validation', () => {
  it('accepts the engineering test network', () => {
    expect(validateNetwork(engineeringTestNetwork)).toEqual([]);
  });

  it.each<[string, (n: RoadNetwork) => void]>([
    ['unknown-node', (n) => (road(n, 'AR-1').from = 'nowhere')],
    ['duplicate-id', (n) => n.roads.push(structuredClone(n.roads[0]))],
    ['bad-lane', (n) => (road(n, 'AR-1').section.lanes[0].width = -1)],
    ['bad-geometry', (n) => (road(n, 'AR-1').points = [[0, 0, 0]])],
    ['bad-geometry', (n) => (road(n, 'AR-1').points[0][0] = NaN)],
    ['wrong-side', (n) => road(n, 'AR-1').section.lanes.reverse()],
    ['too-steep', (n) => (road(n, 'EX-N2').points[10][2] += 15)],
    ['endpoint-off-node', (n) => (road(n, 'ST-2').points[1][1] += 5)],
    ['join-mismatch', (n) => (road(n, 'EX-N2').startTangent = [1, 1, 0])],
    ['bad-lane-link', (n) => (n.laneLinks[0].toLane = 99)],
    ['bad-lane-link', (n) => (n.laneLinks[0].node = 'j-1')],
    ['undeclared-crossing', (n) => road(n, 'EX-S2').points.forEach((p) => (p[2] = 2))],
    ['false-verification', (n) => (n.geographicStatus = 'verified')],
  ])('detects %s', (code, change) => {
    expect(codes(edit(change))).toContain(code);
  });

  it('refuses to compile an invalid network', () => {
    const broken = edit((n) => (road(n, 'AR-1').from = 'nowhere'));
    expect(() => compileNetwork(broken)).toThrow(/unknown-node/);
  });
});

describe('compiled world', () => {
  it('is synthetic and says so', () => {
    expect(world.manifest.geographicStatus).toBe('synthetic');
    expect(world.manifest.notice).toMatch(/Not Bangkok/);
  });

  it('is continuous at every sector seam, bit for bit', () => {
    const seams = [...world.tiles.values()].flatMap((t) => t.roads.filter((r) => r.endSeam));
    expect(seams.length).toBeGreaterThan(20);
    expect(validateWorld(world.manifest, world.tiles)).toEqual([]);
  });

  it('would notice a one-millimetre crack', () => {
    const tiles = structuredClone(world.tiles);
    const piece = [...tiles.values()].flatMap((t) => t.roads).find((r) => r.startSeam)!;
    piece.frames[2] += 1 / 1024;
    expect(validateWorld(world.manifest, tiles).join()).toMatch(/seam frames differ/);
  });

  it('covers the full length of every road', () => {
    const covered = new Map<string, number>();
    for (const { roads } of world.tiles.values()) {
      for (const { roadId, frames } of roads) {
        const length = frames[frames.length - 7] - frames[0];
        covered.set(roadId, (covered.get(roadId) ?? 0) + length);
      }
    }
    for (const r of engineeringTestNetwork.roads) {
      const { length } = roadCurve(engineeringTestNetwork, r);
      expect(covered.get(r.id)).toBeCloseTo(length, 3);
    }
  });

  it('keeps piers off the roads underneath', () => {
    const index = loadedIndex();
    let piers = 0;
    for (const [id, t] of world.tiles) {
      const o = sectorOrigin(parseSectorId(id));
      for (const p of t.piers) {
        piers++;
        expect(index.sample(p.x + o.x, p.z + o.z, 1)!.roadId).toBeNull();
      }
    }
    expect(piers).toBeGreaterThan(100);
  });
});

describe('sector meshes', () => {
  const tiles = [...world.tiles.values()];

  const normalMismatch = (m: MeshData): number => {
    let wrong = 0;
    for (let i = 0; i < m.indices.length; i += 3) {
      const [a, b, c] = [m.indices[i], m.indices[i + 1], m.indices[i + 2]];
      const p = (v: number, k: number) => m.positions[v * 3 + k];
      const u = [0, 1, 2].map((k) => p(b, k) - p(a, k));
      const v = [0, 1, 2].map((k) => p(c, k) - p(a, k));
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const facing = n.reduce((sum, value, k) => sum + value * m.normals[a * 3 + k], 0);
      if (Math.hypot(...n) > 1e-3 && facing <= 0) wrong++;
    }
    return wrong;
  };

  it('winds every triangle towards its normal', () => {
    for (const t of tiles) {
      const { pavement, concrete, markings } = buildSectorMeshes(t, 'full');
      for (const m of [pavement, concrete, markings]) if (m) expect(normalMismatch(m)).toBe(0);
    }
  });

  it('is cheaper at reduced detail', () => {
    const triangles = (detail: 'full' | 'reduced') =>
      tiles
        .flatMap((t) => Object.values(buildSectorMeshes(t, detail)) as (MeshData | null)[])
        .reduce((sum, m) => sum + (m?.indices.length ?? 0) / 3, 0);
    expect(triangles('reduced')).toBeLessThan(triangles('full') * 0.35);
  });

  it('slices and decimates frames without losing the ends', () => {
    const f = [0, 0, 0, 0, 1, 0, 0, 10, 10, 0, 0, 1, 0, 0, 20, 20, 0, 0, 1, 0, 0];
    const cut = sliceFrames(f, 5, 12)!;
    expect([cut[0], cut[1], cut[7], cut[14], cut[15]]).toEqual([5, 5, 10, 12, 12]);
    expect(sliceFrames(f, 30, 40)).toBeNull();
    expect(decimateFrames(f, 5)).toEqual([...f.slice(0, 7), ...f.slice(14)]);
  });
});

describe('RoadSurfaceIndex', () => {
  const index = loadedIndex();

  it('separates the viaduct from the street beneath it', () => {
    const { x, z } = toWorld(-9, 3000);
    expect(index.sample(x, z, 1)).toMatchObject({ roadId: 'AR-2', height: 0 });
    const deck = index.sample(x, z, 30)!;
    expect(deck.roadId).toBe('EX-N4');
    expect(deck.height).toBeCloseTo(16, 2);
  });

  it('has no holes along any lane, including seams, joins and junctions', () => {
    for (const r of engineeringTestNetwork.roads) {
      const curve = roadCurve(engineeringTestNetwork, r);
      for (let s = 0; s <= curve.length; s += 0.5) {
        const { position: p } = curve.sample(s);
        const hit = index.sample(p.x, p.z, p.y + 0.5)!;
        expect(Math.abs(hit.height - p.y), `${r.id} at ${s}`).toBeLessThan(0.02);
      }
    }
    for (let e = -290; e <= -230; e += 0.5) {
      const { x, z } = toWorld(e, 2996);
      expect(index.sample(x, z, 1)!.height).toBe(0);
    }
  });

  it('falls back to terrain off-road and to null where nothing is loaded', () => {
    const { x, z } = toWorld(-700, 2950);
    expect(index.sample(x, z, 5)).toMatchObject({ surface: 'ground', height: -0.12 });
    expect(index.sample(0, 0, 5)).toBeNull();
  });
});

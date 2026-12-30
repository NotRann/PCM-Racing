import { describe, expect, it } from 'vitest';
import { backdropMesh, buildingGeometry, buildingMeshes } from '../../src/rendering/cityMesh';
import type { CityMesh } from '../../src/rendering/cityMeshData';
import { levelsAt } from '../../src/rendering/detailFade';
import { QUALITY } from '../../src/rendering/quality';
import type { Building, BuildingStyle } from '../../src/world/worldFormat';
import { BACKDROP_STRIDE } from '../../world-data/bkk-ddm-01/infill';
import { buildBangkokWorld } from '../../world-data/bkk-ddm-01/world';

const block = (style: BuildingStyle, height: number, seed: number, near = true): Building => ({
  id: `T-${style}-${seed}`, ring: [0, 0, 0, 24, 16, 24, 16, 0], height, style, seed, known: true, near,
}); // prettier-ignore
const STYLES: BuildingStyle[] = ['shophouse', 'apartment', 'office', 'glass', 'industrial', 'house']; // prettier-ignore
const top = (m: CityMesh | null) => {
  let y = -Infinity;
  for (let i = 1; i < m!.positions.length; i += 3) y = Math.max(y, m!.positions[i]);
  return y;
};
const sound = (m: CityMesh) => {
  expect(m.positions.every(Number.isFinite)).toBe(true);
  expect(m.normals.every(Number.isFinite)).toBe(true);
  expect(Math.max(...m.indices.slice(0, 5000))).toBeLessThan(m.positions.length / 3);
};

describe('buildings', () => {
  it('are whole for every style, height and seed', () => {
    for (const style of STYLES) {
      for (const height of [4, 12, 30, 90, 210]) {
        for (const seed of [0.1, 0.45, 0.83]) {
          const { bodies, relief } = buildingMeshes([block(style, height, seed)], 0);
          sound(bodies!);
          if (relief) sound(relief);
          // Lift shafts, tanks and crowns stand on the roof, but do not make a new building.
          expect(top(bodies)).toBeGreaterThanOrEqual(height * 0.9);
          expect(top(bodies)).toBeLessThan(height * 1.3 + 9);
        }
      }
    }
  });

  it('are built the same every time and differ by their seed', () => {
    const of = (seed: number) => buildingGeometry([block('shophouse', 13, seed)], 0)!;
    expect(of(0.3).positions).toEqual(of(0.3).positions);
    const shapes = [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95].map((s) => {
      const m = of(s);
      return `${m.positions.length} ${m.colors[0].toFixed(3)} ${top(m).toFixed(1)}`;
    });
    expect(new Set(shapes).size).toBeGreaterThan(4);
  });

  it('get ledges and equipment only where one comes close', () => {
    expect(buildingMeshes([block('apartment', 24, 0.4, false)], 0).relief).toBeNull();
    const near = buildingMeshes([block('apartment', 24, 0.4)], 0);
    expect(near.relief!.positions.length).toBeGreaterThan(near.bodies!.positions.length);
  });

  it('leave the lower settings a complete city with fewer small parts', () => {
    const { low, medium, high } = QUALITY;
    expect(low.reliefRange).toBeGreaterThan(60);
    expect(low.reliefRange).toBeLessThan(medium.reliefRange);
    expect(medium.reliefRange).toBeLessThan(high.reliefRange);
    expect([low.reliefSteps, low.wind, low.occupants]).toEqual([0, 0, 0]);
    expect(high.reliefSteps).toBeGreaterThan(medium.reliefSteps);
    // Neighbouring levels overlap while they fade, and there is never none.
    for (let d = 0; d < 200; d++) expect(levelsAt(d, [22, 75]).length).toBeGreaterThan(0);
  });
});

describe('the city that no map shows', () => {
  const world = buildBangkokWorld();
  const all = [...world.tiles.values()].flatMap((t) => t.scenery?.buildings ?? []);

  it('is marked as invented and told apart from mapped buildings', () => {
    const invented = all.filter((b) => b.invented);
    expect(invented.length).toBeGreaterThan(2000);
    for (const b of invented) {
      expect(b.id).toMatch(/^FILL-\d+$/);
      expect(b.known).toBe(false);
    }
    expect(all.filter((b) => !b.invented && b.id.startsWith('FILL'))).toEqual([]);
    const ids = all.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('continues to the horizon in one mesh', () => {
    const { backdrop } = world;
    expect(backdrop.length % BACKDROP_STRIDE).toBe(0);
    const m = backdropMesh(backdrop, 0)!;
    sound(m);
    expect(m.centres.length / 2).toBe(m.positions.length / 3);
    expect(m.indices.length / 3).toBeLessThan(90_000);
  });
});
